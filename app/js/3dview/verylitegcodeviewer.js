"use strict";

// This is a simplified and updated version of http://gcode.joewalnes.com/
// Updated with code from http://chilipeppr.com/tinyg's 3D viewer to support more CNC type Gcode
// Simplified by Andrew Hodel in 2015
// Updated by PvdW in 2016 for S-Value lasers
// Updates by PvdW in 2017 - new arc code from http://chilipeppr.com
// Updates by PvdW in 2017 - AUTODETECT MAX S VALUE
// Updated by PvdW in 2017 - Parse GCODE to find starting temperatures (preheat machine)
// Updated by PvdW in 2018 - Webworker Version
// Updated by PvdW in 2019 - Improve Performance
// Updated by PvdW in 2021 - New Sim Data, Smaller footprint, more efficient "lines" userData
// Updated by Ivo in 2026 - Fixed arc maths, removed dependency on THREE, removed fake points, more precise job estimate

self.onmessage = function(e) {
  try {
    const object = createObjectFromGCode(e.data.data, e.data.generateGeo, e.data.machineParams);

    // use transferrable arrays for the raw data, which avoids serializing across threads
    const gArray = new Int8Array(new ArrayBuffer(object.linePoints.length));
    const srcArray = new Int32Array(new ArrayBuffer(object.linePoints.length * 4));
    const offsetArray = new Int32Array(new ArrayBuffer(object.linePoints.length * 4));
    const startArray = new Float32Array(new ArrayBuffer(object.linePoints.length * 4));
    const durationArray = new Float32Array(new ArrayBuffer(object.linePoints.length * 4));
    const xArray = new Float32Array(new ArrayBuffer(object.linePoints.length * 4));
    const yArray = new Float32Array(new ArrayBuffer(object.linePoints.length * 4));
    const zArray = new Float32Array(new ArrayBuffer(object.linePoints.length * 4));
    const aArray = new Float32Array(new ArrayBuffer(object.flags.a ? object.linePoints.length * 4 : 0));

    for (let i = 0; i < object.linePoints.length; i++) {
      const point = object.linePoints[i];
      gArray[i] = point.g;
      srcArray[i] = point.src;
      offsetArray[i] = point.offset;
      startArray[i] = point.startTime;
      durationArray[i] = point.duration;
      xArray[i] = point.x;
      yArray[i] = point.y;
      zArray[i] = point.z;
      if (object.flags.a) {
        aArray[i] = point.a;
      }
    }

    const result = {
      pointCount: object.linePoints.length,
      totalTime: object.totalTime,
      preciseEstimate: e.data.generateGeo && !!e.data.machineParams,
      boundingBox: object.boundingBox,
      toolRanges: object.toolRanges,
      flags: object.flags,
      gArray: gArray,
      srcArray: srcArray,
      offsetArray: offsetArray,
      startArray: startArray,
      durationArray: durationArray,
      xArray: xArray,
      yArray: yArray,
      zArray: zArray,
      aArray: aArray,
    };

    self.postMessage(result, [
      gArray.buffer,
      srcArray.buffer,
      offsetArray.buffer,
      startArray.buffer,
      durationArray.buffer,
      xArray.buffer,
      yArray.buffer,
      zArray.buffer,
      aArray.buffer]);
  }
  catch (ex) {
    self.postMessage({error: ex.toString()});
    throw ex;
  }
}

// Number of linear segments to use when approximating an arc.
// A better approach would be to make this depend on the total length.
const ARC_SEGMENT_COUNT = 20;

// A time multiplier to account for slowdowns due to acceleration.
// A better approach would be to take into account the sharpness of each turn.
// The specific machine settings can also be considered.
const TIME_FUDGE_FACTOR = 1.32;

// The new more precise algorithm works much better. Add 1% fudge to be on the safe side
const TIME_FUDGE_FACTOR_PRECISE = 1.01;

const gcodeHandlers = {
  // G0: rapid move
  G0: function(parser, args) {
    args.g = 0;
    parser.handleLineCommand(args);
    return true;
  },

  // G1: feed move
  G1: function(parser, args) {
    args.g = 1;
    parser.handleLineCommand(args);
    return true;
  },

  // G2: CW arc
  G2: function(parser, args) {
    args.g = 2;
    parser.handleArcCommand(args);
    return true;
  },

  // G3: CCW arc
  G3: function(parser, args) {
    args.g = 3;
    parser.handleArcCommand(args);
    return true;
  },

  G28: function(parser, args) {
    parser.flags.g28 = true;
  },

  G30: function(parser, args) {
    parser.flags.g30 = true;
  },

  // G73: drill cycle
  G73: function(parser, args) {
    args.g = 1; // treat as G1
    parser.handleLineCommand(args);
    return true;
  },

  // G92: set temporary offset
  G92: function(parser, args) {
    if (args.x !== undefined && !isNaN(parser.lastPoint.x)) {
      parser.offsetG92.x = parser.lastPoint.x - args.x;
    }
    if (args.y !== undefined && !isNaN(parser.lastPoint.y)) {
      parser.offsetG92.y = parser.lastPoint.y - args.y;
    }
    if (args.z !== undefined && !isNaN(parser.lastPoint.z)) {
      parser.offsetG92.z = parser.lastPoint.z - args.z;
    }
    if (args.a !== undefined && !isNaN(parser.lastPoint.a)) {
      parser.offsetG92.a = parser.lastPoint.a - args.a;
    }
    return false;
  },

  // M3: spindle forward
  M3: function(parser) {
    parser.addToolRange(parser.tool, 1);
    return false;
  },

  // M4: spindle reverse
  M4: function(parser) {
    parser.addToolRange(parser.tool, -1);
    return false;
  },

  // M5: spindle off
  M5: function(parser) {
    parser.addToolRange(-1);
    return false;
  },

  // M6: toolchange
  M6: function() {
    return false;
  },
};

// Mode-setting non-motion commands, of which many may appear on one line
// These take no arguments
const gcodeModalHandlers = {
  // G17: select XY arc plane
  G17: function(parser) {
    parser.arcPlane = "G17";
  },

  // G18: select ZX arc plane
  G18: function(parser) {
    parser.arcPlane = "G18";
  },

  // G19: select YZ arc plane
  G19: function(parser) {
    parser.arcPlane = "G19";
  },

  // G20: switch to inches
  G20: function(parser) {
    parser.isUnitsMm = false;
  },

  // G21: switch to mm
  G21: function(parser) {
    parser.isUnitsMm = true;
  },

  // G53 - G59: change coordinate system (the commands are accepted, but don't do anything since we don't know anything about WCOs)
  G53: function(parser) { parser.flags.g53 = true; },
  G54: function() {},
  G55: function() {},
  G56: function() {},
  G57: function() {},
  G58: function() {},
  G59: function() {},

  // G90: use absolute positions for XYZ (more accurately, relative to G92)
  G90: function(parser) {
    parser.relative = false;
  },

  // G90.1: use absolute positions for IJK (not supported by grbl or grblHAL)
  'G90.1': function(parser) {
    parser.ijkrelative = false;
  },

  // G91: use relative positions for XYZ
  G91: function(parser) {
    parser.relative = true;
  },

  // G91.1: use relative positions for IJK
  'G91.1': function(parser) {
    parser.ijkrelative = true;
  },

  // G92.1: clear temporary offset G92
  'G92.1': function(parser) {
    parser.offsetG92 = {x: 0, y: 0, z: 0, a: 0};
  },

  // G93: feed rate is inverse
  'G93': function(parser) {
    parser.feedMode = 93;
  },

  // G94: feed rate is normal
  'G94': function(parser) {
    parser.feedMode = 94;
  },
};

class GCodeParser {

constructor(handlers, modalHandlers, generateGeo, machineParams) {
  this.handlers = handlers;
  this.modalHandlers = modalHandlers;
  this.src = 0;
  this.offset = 0;
  this.lastPoint = {x: NaN, y: NaN, z: NaN, a: NaN};
  this.offsetG92 = {x: 0, y: 0, z: 0, a: 0};
  this.lastMove = "G1";
  this.feedrate = 0;
  this.feedMode = 94;
  this.speed = 0;
  this.tool = 0;
  this.relative = false;
  this.ijkrelative = true; // For Mach3 Arc IJK Absolute mode
  this.arcPlane = "G17";
  this.totalTime = 0;
  this.isUnitsMm = true;
  this.linePoints = [];
  this.linePointCount = 0;
  this.toolRanges = [];
  this.currentToolRange = null;
  this.generateGeo = generateGeo;

  this.firstX = undefined;
  this.firstY = undefined;
  this.firstA = undefined;
  this.minX = undefined;
  this.maxX = undefined;
  this.minY = undefined;
  this.maxY = undefined;
  this.minZ = undefined;
  this.maxZ = undefined;
  this.minA = undefined;
  this.maxA = undefined;
  this.flags = {g28: false, g30: false, g53: false};

  if (machineParams) {
    machineParams.xMaxFeed /= 60;
    machineParams.yMaxFeed /= 60;
    machineParams.zMaxFeed /= 60;
    machineParams.aMaxFeed /= 60;
  };
  this.machineParams = machineParams;
}

calcPointDistance(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  if (this.flags.a) {
    const da = b.a - a.a;
    return Math.sqrt(dx*dx + dy*dy + dz*dz + da*da);
  }
  else {
    return Math.sqrt(dx*dx + dy*dy + dz*dz);
  }
}

addLinePoint(point) {
  const x = point.x;
  const y = point.y;
  const z = point.z;
  const a = point.a;

  if (!isNaN(x)) {
    this.flags.x = true;
    if (this.firstX == undefined) {
      this.firstX = x;
    }
    if (this.minX == undefined || this.minX > x) {
      this.minX = x;
    }
    if (this.maxX == undefined || this.maxX < x) {
      this.maxX = x;
    }
  }

  if (!isNaN(y)) {
    this.flags.y = true;
    if (this.firstY == undefined) {
      this.firstY = y;
    }
    if (this.minY == undefined || this.minY > y) {
      this.minY = y;
    }
    if (this.maxY == undefined || this.maxY < y) {
      this.maxY = y;
    }
  }

  if (!isNaN(z)) {
    this.flags.z = true;
    if (this.minZ == undefined || this.minZ > z) {
      this.minZ = z;
    }
    if (this.maxZ == undefined || this.maxZ < z) {
      this.maxZ = z;
    }
  }

  if (!isNaN(a)) {
    this.flags.a = true;
    if (this.firstA == undefined) {
      this.firstA = a;
    }
    if (this.minA == undefined || this.minA > a) {
      this.minA = a;
    }
    if (this.maxA == undefined || this.maxA < a) {
      this.maxA = a;
    }
  }

  if (this.generateGeo) {
    if (!this.flags.a) {
      delete point.a;
    }
    point.startTime = this.totalTime;
    this.linePoints.push(point);
  }
  this.linePointCount++;
  this.totalTime += point.duration;
}

createArcPoints(centerX, centerY, startZ, endZ, radius, startAngle, endAngle, plane) {
  const points = new Array(ARC_SEGMENT_COUNT + 1);
  for (let i = 0; i <= ARC_SEGMENT_COUNT; i++) {
    const angle = (startAngle * (ARC_SEGMENT_COUNT-i) + endAngle * i) / ARC_SEGMENT_COUNT;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    const z = (startZ * (ARC_SEGMENT_COUNT-i) + endZ * i) / ARC_SEGMENT_COUNT;

    switch (plane) {
      case "G17": points[i] = {x: x, y: y, z: z}; break;
      case "G18": points[i] = {x: y, y: z, z: x}; break;
      case "G19": points[i] = {x: z, y: x, z: y}; break;
    }
  }

  return points;
}

createArcPointsA(centerX, centerY, startZ, endZ, startA, endA, radius, startAngle, endAngle, plane) {
  const points = new Array(ARC_SEGMENT_COUNT + 1);
  for (let i = 0; i <= ARC_SEGMENT_COUNT; i++) {
    const angle = (startAngle * (ARC_SEGMENT_COUNT-i) + endAngle * i) / ARC_SEGMENT_COUNT;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    const z = (startZ * (ARC_SEGMENT_COUNT-i) + endZ * i) / ARC_SEGMENT_COUNT;
    const a = (startA * (ARC_SEGMENT_COUNT-i) + endA * i) / ARC_SEGMENT_COUNT;

    switch (plane) {
      case "G17": points[i] = {x: x, y: y, z: z, a: a}; break;
      case "G18": points[i] = {x: y, y: z, z: x, a: a}; break;
      case "G19": points[i] = {x: z, y: x, z: y, a: a}; break;
    }
  }

  return points;
}

createArcFrom2PtsAndCenter(vp1, vp2, center, clockwise) {
  const p1deltaX = vp1.x - center.x;
  const p1deltaY = vp1.y - center.y;
  const p1deltaZ = vp1.z - center.z;

  const p2deltaX = vp2.x - center.x;
  const p2deltaY = vp2.y - center.y;
  const p2deltaZ = vp2.z - center.z;

  switch (this.arcPlane) {
    case "G17": { // XY
      const radius = Math.sqrt(p1deltaX*p1deltaX + p1deltaY*p1deltaY);
      const radius2 = Math.sqrt(p2deltaX*p2deltaX + p2deltaY*p2deltaY);

      if (Math.abs(radius - radius2) > 0.01) {
        console.log("Line: ", this.src, "Radiuses not equal. r1:", radius, ", r2:", radius2, "difference:", Math.abs(radius - radius2));
      }

      // Find start and end angles
      let startAngle = Math.atan2(p1deltaY, p1deltaX);
      let endAngle = Math.atan2(p2deltaY, p2deltaX);
      if ((vp2.x-vp1.x)*(vp2.x-vp1.x) + (vp2.y-vp1.y)*(vp2.y-vp1.y) < 0.0001) {
        // start and end points are close together, draw a full circle
        endAngle = clockwise ? (startAngle - 2 * Math.PI) : (startAngle + 2 * Math.PI);
      }
      else {
        if (clockwise && startAngle < endAngle) { // order clockwise
          startAngle += 2*Math.PI;
        }
        else if (!clockwise && endAngle < startAngle) { // order counterclockwise
          endAngle += 2*Math.PI;
        }
      }
      if (this.flags.a) {
        return this.createArcPointsA(center.x, center.y, vp1.z, vp2.z, vp1.a, vp2.a, radius, startAngle, endAngle, "G17");
      }
      else {
        return this.createArcPoints(center.x, center.y, vp1.z, vp2.z, radius, startAngle, endAngle, "G17");
      }
    }

    case "G18": { // ZX
      const radius = Math.sqrt(p1deltaX*p1deltaX + p1deltaZ*p1deltaZ);
      const radius2 = Math.sqrt(p2deltaX*p2deltaX + p2deltaZ*p2deltaZ);

      if (Math.abs(radius - radius2) > 0.01) {
        console.log("Line: ", this.src, "Radiuses not equal. r1:", radius, ", r2:", radius2, "difference:", Math.abs(radius - radius2));
      }

      let startAngle = Math.atan2(p1deltaX, p1deltaZ);
      let endAngle = Math.atan2(p2deltaX, p2deltaZ);
      if ((vp2.z-vp1.z)*(vp2.z-vp1.z) + (vp2.x-vp1.x)*(vp2.x-vp1.x) < 0.0001) {
        endAngle = clockwise ? (startAngle - 2 * Math.PI) : (startAngle + 2 * Math.PI);
      }
      else {
        if (clockwise && startAngle < endAngle) {
          startAngle += 2*Math.PI;
        }
        else if (!clockwise && endAngle < startAngle) {
          endAngle += 2*Math.PI;
        }
      }
      if (this.flags.a) {
        return this.createArcPointsA(center.z, center.x, vp1.y, vp2.y, vp1.a, vp2.a, radius, startAngle, endAngle, "G18");
      }
      else {
        return this.createArcPoints(center.z, center.x, vp1.y, vp2.y, radius, startAngle, endAngle, "G18");
      }
    }

    case "G19": { // YZ
      const radius = Math.sqrt(p1deltaY*p1deltaY + p1deltaZ*p1deltaZ);
      const radius2 = Math.sqrt(p2deltaY*p2deltaY + p2deltaZ*p2deltaZ);

      if (Math.abs(radius - radius2) > 0.01) {
        console.log("Line: ", this.src, "Radiuses not equal. r1:", radius, ", r2:", radius2, "difference:", Math.abs(radius - radius2));
      }

      let startAngle = Math.atan2(p1deltaZ, p1deltaY);
      let endAngle = Math.atan2(p2deltaZ, p2deltaY);
      if ((vp2.y-vp1.y)*(vp2.y-vp1.y) + (vp2.z-vp1.z)*(vp2.z-vp1.z) < 0.0001) {
        endAngle = clockwise ? (startAngle - 2 * Math.PI) : (startAngle + 2 * Math.PI);
      }
      else {
        if (clockwise && startAngle < endAngle) {
          startAngle += 2*Math.PI;
        }
        else if (!clockwise && endAngle < startAngle) {
          endAngle += 2*Math.PI;
        }
      }
      if (this.flags.a) {
        return this.createArcPointsA(center.y, center.z, vp1.x, vp2.x, vp1.a, vp2.a, radius, startAngle, endAngle, "G19");
      }
      else {
        return this.createArcPoints(center.y, center.z, vp1.x, vp2.x, radius, startAngle, endAngle, "G19");
      }
    }
  }
}

addArcSegment(args, p1, p2, arcInfo) {
  // technically arcs are not well defined until the start position is known, but for viewer purposes replace NaN with sensible defaults
  const vp2 = {
    x: isNaN(p2.x) ? 0 : p2.x,
    y: isNaN(p2.y) ? 0 : p2.y,
    z: isNaN(p2.z) ? 0 : p2.z,
    a: isNaN(p2.a) ? 0 : p2.a};
  const vp1 = {
    x: isNaN(p1.x) ? vp2.x : p1.x,
    y: isNaN(p1.y) ? vp2.y : p1.y,
    z: isNaN(p1.z) ? vp2.z : p1.z,
    a: isNaN(p1.a) ? vp2.a : p1.a};

  // if this is an R arc gcode command, we're given the radius, so we
  // don't have to calculate it. however we need to determine center
  // of arc
  let center;
  if (args.r != null) {
    const radius = parseFloat(arcInfo.r);

    // First, find the point halfway between your two points.  We'll call it p3
    const x3 = (vp1.x + vp2.x) / 2;
    const y3 = (vp1.y + vp2.y) / 2;
    const z3 = (vp1.z + vp2.z) / 2;

    // Second, find the vector from p1 to p3
    const deltaX = x3 - vp1.x;
    const deltaY = y3 - vp1.y;
    const deltaZ = z3 - vp1.z;

    switch (this.arcPlane) {
      case "G17": { // XY
        const halfSq = deltaX*deltaX + deltaY*deltaY; // squared half distsance
        const distSq = radius*radius - halfSq; // squared distsance from p3 to the center
        if (distSq < 0) {
          // the points are further apart than twice the radius, which is invalid. pick the mid point
          console.log("Radius is too small:", radius, "Should be at least:", Math.sqrt(halfSq));
          center = {x: x3, y: y3, z: z3};
        }
        else {
          let scale = Math.sqrt(distSq / halfSq); // ratio between the half vector length and the distance from p3 to the center
          if ((arcInfo.clockwise ? -radius : radius) < 0) scale = -scale; // flip the sign if necessary
          center = {x: x3 - deltaY*scale, y: y3 + deltaX*scale, z: z3}; // the Z is irrelevant, so just pick the middle z3
        }
        break;
      }

      case "G18": { // ZX
        const halfSq = deltaZ*deltaZ + deltaX*deltaX;
        const distSq = radius*radius - halfSq;
        if (distSq < 0) {
          console.log("Radius is too small:", radius, "Should be at least:", Math.sqrt(halfSq));
          center = {x: x3, y: y3, z: z3};
        }
        else {
          let scale = Math.sqrt(distSq / halfSq);
          if ((arcInfo.clockwise ? -radius : radius) < 0) scale = -scale;
          center = {x: x3 + deltaZ*scale, y: y3, z: z3 - deltaX*scale};
        }
        break;
      }

      case "G19": { // YZ
        const halfSq = deltaY*deltaY + deltaZ*deltaZ;
        const distSq = radius*radius - halfSq;
        if (distSq < 0) {
          console.log("Radius is too small:", radius, "Should be at least:", Math.sqrt(halfSq));
          center = {x: x3, y: y3, z: z3};
        }
        else {
          let scale = Math.sqrt(distSq / halfSq);
          if ((arcInfo.clockwise ? -radius : radius) < 0) scale = -scale;
          center = {x: x3, y: y3 - deltaZ*scale, z: z3 + deltaY*scale};
        }
        break;
      }
    }
  }
  else {
    // this code deals with IJK gcode commands
    center = {x: arcInfo.i, y: arcInfo.j, z: arcInfo.k};
  }

  const arcPoints = this.createArcFrom2PtsAndCenter(vp1, vp2, center, arcInfo.clockwise);

  const segLength = this.calcPointDistance(arcPoints[0], arcPoints[1]);
  let duration = 0;
  let feed = this.feedrate > 0 ? this.feedrate : 1000;
  if (this.feedMode == 93) {
    duration = 1 / (this.feedrate * (arcPoints.length - 1));
    feed = Math.max(segLength / duration, 1);
  }
  else {
    // calc length of one segment of the arc, they should all be the same
    if (segLength > 0) {
      duration = segLength / feed;
    }
  }
  duration = duration * TIME_FUDGE_FACTOR;

  // The first point of the arc matches the starting position and should normally be skipped.
  // However if this is an edge case where the arc is the first command, add the first point with time 0
  if (this.linePointCount == 0) {
    this.addLinePoint({
      src: this.src,
      offset: this.offset,
      x: arcPoints[0].x,
      y: arcPoints[0].y,
      z: arcPoints[0].z,
      a: arcPoints[0].a,
      g: 2,
      duration: 0,
      feed: feed,
    });
  }
  for (let i = 1; i < arcPoints.length; i++) {
    this.addLinePoint({
      src: this.src,
      offset: this.offset,
      x: arcPoints[i].x,
      y: arcPoints[i].y,
      z: arcPoints[i].z,
      a: arcPoints[i].a,
      g: 2,
      duration: duration,
      feed: feed,
    });
  }
}

addLineSegment(args, p1, p2) {
  // replace NaNs with sensible defaults
  const vp2 = {
    x: isNaN(p2.x) ? 0 : p2.x,
    y: isNaN(p2.y) ? 0 : p2.y,
    z: isNaN(p2.z) ? 0 : p2.z,
    a: isNaN(p2.a) ? 0 : p2.a};
  const vp1 = {
    x: isNaN(p1.x) ? vp2.x : p1.x,
    y: isNaN(p1.y) ? vp2.y : p1.y,
    z: isNaN(p1.z) ? vp2.z : p1.z,
    a: isNaN(p1.a) ? vp2.a : p1.a};

  const dist = this.calcPointDistance(vp1, vp2);

  let duration = 0;
  let feed;
  if (args.g != 0 && this.feedMode == 93) {
    duration = 1 / this.feedrate;
    feed = dist / duration;
  }
  else {
    if (this.machineParams) {
      // the "10000" for G0 will be capped by the machineParams during recalcTotalTime
      feed = args.g == 0 ? 10000 : (this.feedrate ? this.feedrate : 1000);
    }
    else {
      // the "1000" for G0 will be replaced during simulation with the real rapid rate from $110
      feed = args.g == 0 ? 1000 : (this.feedrate ? this.feedrate : 1000);
    }
    duration = dist / feed;
  }
  duration = duration * TIME_FUDGE_FACTOR;

  this.addLinePoint({
    src: this.src,
    offset: this.offset,
    x: p2.x,
    y: p2.y,
    z: p2.z,
    a: p2.a,
    g: args.g,
    duration: duration,
    feed: feed,
  });
}

addToolRange(tool, direction) {
  if (this.currentToolRange) {
    if (this.currentToolRange.tool == tool && this.currentToolRange.direction == direction) return; // no change
    this.currentToolRange.endLine = this.src;
    this.currentToolRange.endPoint = this.linePointCount;
    this.toolRanges.push(this.currentToolRange);
    this.currentToolRange = null;
  }
  if (tool != -1) {
    this.currentToolRange = {
      tool: tool,
      direction: direction,
      startLine: this.src,
      startPoint: this.linePointCount};
  }
}

handleLineCommand(args) {
  if (args.x === undefined && args.y === undefined && args.z === undefined) {
    return; // needs a motion on at least one axis
  }

  const origin = this.relative ? this.lastPoint : this.offsetG92;
  const newPoint = {
    x: args.x !== undefined ? args.x + origin.x: this.lastPoint.x,
    y: args.y !== undefined ? args.y + origin.y: this.lastPoint.y,
    z: args.z !== undefined ? args.z + origin.z: this.lastPoint.z,
    a: args.a !== undefined ? args.a + origin.a: this.lastPoint.a,
  };

  this.addLineSegment(args, this.lastPoint, newPoint);
  if (!isNaN(newPoint.x)) this.lastPoint.x = newPoint.x;
  if (!isNaN(newPoint.y)) this.lastPoint.y = newPoint.y;
  if (!isNaN(newPoint.z)) this.lastPoint.z = newPoint.z;
  if (!isNaN(newPoint.a)) this.lastPoint.a = newPoint.a;
}

handleArcCommand(args) {
  if (args.x === undefined && args.y === undefined && args.z === undefined && args.a === undefined) {
    return; // needs a motion on at least one axis
  }

  let origin = this.relative ? this.lastPoint : this.offsetG92;
  const arcInfo = {};
  const newPoint = {
    x: args.x !== undefined ? args.x + origin.x: this.lastPoint.x,
    y: args.y !== undefined ? args.y + origin.y: this.lastPoint.y,
    z: args.z !== undefined ? args.z + origin.z: this.lastPoint.z,
    a: args.a !== undefined ? args.a + origin.a: this.lastPoint.a,
  };
  if (args.r !== undefined) {
    arcInfo.r = args.r;
  }
  else {
    origin = this.ijkrelative ? this.lastPoint : this.offsetG92;
    arcInfo.i = args.i !== undefined ? origin.x + args.i : this.lastPoint.x;
    arcInfo.j = args.j !== undefined ? origin.y + args.j : this.lastPoint.y;
    arcInfo.k = args.k !== undefined ? origin.z + args.k : this.lastPoint.z;
    if (isNaN(arcInfo.i)) arcInfo.i = 0;
    if (isNaN(arcInfo.j)) arcInfo.j = 0;
    if (isNaN(arcInfo.k)) arcInfo.k = 0;
  }
  arcInfo.clockwise = (args.g == 2);

  this.addArcSegment(args, this.lastPoint, newPoint, arcInfo);
  if (!isNaN(newPoint.x)) this.lastPoint.x = newPoint.x;
  if (!isNaN(newPoint.y)) this.lastPoint.y = newPoint.y;
  if (!isNaN(newPoint.z)) this.lastPoint.z = newPoint.z;
  if (!isNaN(newPoint.a)) this.lastPoint.a = newPoint.a;
}

parseLine(text, src, offset) {
  // remove comments
  text = text.replace(/\(.*?\)/g, "");
  text = text.replace(/;.*$/, "");

  // remove line numbers if exist
  if (text.match(/^N/i)) {
    // yes, there's a line num
    text = text.replace(/^N\d+\s*/ig, "");
  }

  // collapse leading zero g cmds to no leading zero
  text = text.replace(/G00/i, 'G0');
  text = text.replace(/G0(\d)/i, 'G$1');
  // add spaces before g cmds and xyzabcijkf params
  text = text.replace(/([gmtxyzabcijkfst])/ig, " $1");
  // remove spaces after xyzabcijkf params because a number should be directly after them
  text = text.replace(/([xyzabcijkfst])\s+/ig, "$1");
  // remove front and trailing space
  text = text.trim();

  if (text.length == 0) return;

  const tokens = [];
  // Execute any non-motion commands and T/F/S params on the line immediately
  // Add other commands to the tokens list for later handling
  text.split(/\s+/).forEach((token) => {
    if (token.length == 0) return;
    const modalHandler = this.modalHandlers[token.toUpperCase()];
    if (modalHandler) {
      modalHandler(this);
    }
    else if (token[0] == "T") {
      this.tool = parseInt(token.substring(1));
    }
    else if (token[0] == "F") {
      this.feedrate = this.isUnitsMm ? parseFloat(token.substring(1)) : (parseFloat(token.substring(1)) * 25.4);
    }
    else if (token[0] == "S") {
      this.speed = parseInt(token.substring(1));
    }
    else {
      tokens.push(token);
    }
  });

  if (tokens.length == 0) return;

  this.src = src;
  this.offset = offset;

  const args = {};
  tokens.forEach((token) => {
    const key = token[0].toLowerCase();
    const value = parseFloat(token.substring(1));
    if (!this.isUnitsMm && "xyz".includes(key)) {
      args[key] = value * 25.4;
    }else {
      args[key] = value;
    }
  });

  let command;
  if (args.g != undefined) {
    command = "G" + args.g;
  }
  else if (args.m != undefined) {
    command = "M" + args.m;
  }
  else {
    command = this.lastMove;
  }

  const handler = this.handlers[command];
  if (handler && handler(this, args)) {
    // if the handler returns true, then this is a move command that can be used as a default for future moves
    this.lastMove = command;
  }
}

parseGcode(gcode) {
  const regex = /\r?\n/g;
  let offset = 0;
  let progress = 0;
  let src = 0;
  while (true) {
    regex.lastIndex = offset;
    const end = regex.exec(gcode);
    const line = gcode.slice(offset, end ? end.index : undefined);

    if (src % 100 === 0) {
      const p = Math.floor((offset / gcode.length) * 100);
      if (p > progress) {
        self.postMessage({
          progress: p,
        });
        progress = p;
      }
    }

    this.parseLine(line, src, offset);

    if (!end) {
      break;
    }
    src++;
    offset = end.index + end[0].length;
  }
  this.addToolRange(-1);

  // replace XY=NaN with the first known coordinates
  // replace Z=NaN with the highest Z in the object
  for (let point of this.linePoints) {
    if (isNaN(point.x)) {
      point.x = this.firstX || 0;
    }
    if (isNaN(point.y)) {
      point.y = this.firstY || 0;
    }
    if (isNaN(point.z)) {
      point.z = this.maxZ || 0;
    }
  }

  // replace A=NaN with the first known coordinate
  if (this.flags.a) {
    for (let point of this.linePoints) {
      if (isNaN(point.a)) {
        point.a = this.firstA || 0;
      }
    }
  }

  if (this.machineParams) {
    this.recalcTotalTime();
  }

  self.postMessage({
    progress: 100,
  });
}

// v1 - previous speed, v2 - current speed, v3 - next speed
computeMoveTime(v1, v2, v3, dist, accel) {
  let t1 = Math.abs(v2 - v1) / accel;
  let t3 = Math.abs(v3 - v2) / accel;
  let dist1 = (t1 * (v1 + v2)) / 2;
  let dist3 = (t3 * (v2 + v3)) / 2;
  let dist2 = dist - dist1 - dist3;
  if (dist2 > 0) {
    // enough time to accelerate and decelerate
    let t2 = dist2 / v2;
    return {time: t1 + t2 + t3, feed: v3};
  }
  else if (v1 >= v2) { // v2 >= v3
    if (dist1 > dist) {
      // not enough time to decelerate to v2
      return {time: t1, feed: v3}; // instant deceleration, will underestimate the time
    }
    // decelerate to v2 over t1 and dist1
    dist -= dist1;
    return {time: t1 + 2 * dist / (v2 + v3), feed: v3}; // increase acceleration to match the distance, will underestimate the time
  }
  else { // v1 < v2, v2 >= v3
    let t = Math.abs(v3 - v1) / accel;
    dist2 = (t * (v1 + v3)) / 2;
    if (dist2 > dist) {
      if (v1 < v3) {
        // not enough time to accelerate from v1 to v3
        t = (Math.sqrt(v1*v1 + 2*accel*dist) - v1) / accel;
        return {time: t, feed: v1 + accel * t}; // get as fast as there's time
      }
      else {
        return {time: 2 * dist / (v1 + v3), feed: v3}; // increase acceleration to match the distance, will underestimate the time
      }
    }
    else {
      // enough time to accelerate to vmax and then decelerate to v3
      let vmax = Math.sqrt(accel*dist + (v1*v1 + v3*v3) / 2);
      return {time: (2*vmax - v1 - v3) / accel, feed: v3};
    }
  }
}

computeMaxFeed(dx, dy, dz, da) {
  let tx = Math.abs(dx / this.machineParams.xMaxFeed);
  let ty = Math.abs(dy / this.machineParams.yMaxFeed);
  let tz = Math.abs(dz / this.machineParams.zMaxFeed);
  let t = Math.max(tx, Math.max(ty, tz));
  if (this.flags.a) {
    let ta = Math.abs(da / this.machineParams.aMaxFeed);
    t = Math.max(t, ta);
  }
  return 1 / t;
}

computeMaxAccel(dx, dy, dz, da) {
  let tx = Math.abs(dx / this.machineParams.xAccel);
  let ty = Math.abs(dy / this.machineParams.yAccel);
  let tz = Math.abs(dz / this.machineParams.zAccel);
  let t = Math.max(tx, Math.max(ty, tz));
  if (this.flags.a) {
    let ta = Math.abs(da / this.machineParams.aAccel);
    t = Math.max(t, ta);
  }
  return 1 / t;
}

recalcTotalTime() {
  let linePoints = this.linePoints;
  if (linePoints.length < 2) return; // no points

  linePoints[0].duration = 0;
  let curPoint;
  let dx1, dy1, dz1, da1, len1;

  // find first point
  let pointIdx = 1;
  for (;pointIdx < linePoints.length; pointIdx++) {
    curPoint = linePoints[pointIdx];

    dx1 = curPoint.x - linePoints[0].x;
    dy1 = curPoint.y - linePoints[0].y;
    dz1 = curPoint.z - linePoints[0].z;
    da1 = this.flags.a ? curPoint.a - linePoints[0].a : 0;
    len1 = Math.sqrt((dx1*dx1) + (dy1*dy1) + (dz1*dz1) + (da1*da1));

    if (len1 > 0) {
      dx1 /= len1;
      dy1 /= len1;
      dz1 /= len1;
      da1 /= len1;
      break;
    }

    curPoint.duration = 0;
  }

  let prevFeed = 0;
  for (pointIdx++; pointIdx <= linePoints.length; pointIdx++) {
    let dx2, dy2, dz2, da2;
    let len2;
    let nextFeed;
    let nextPoint;
    if (pointIdx < linePoints.length) {
      nextPoint = linePoints[pointIdx];
      dx2 = nextPoint.x - curPoint.x;
      dy2 = nextPoint.y - curPoint.y;
      dz2 = nextPoint.z - curPoint.z;
      da2 = this.flags.a ? nextPoint.a - curPoint.a : 0;
      len2 = Math.sqrt((dx2*dx2) + (dy2*dy2) + (dz2*dz2) + (da2*da2));
      if (len2 == 0) {
        // no movement, skip to the next point
        curPoint.duration = 0;
        continue;
      }
      dx2 /= len2;
      dy2 /= len2;
      dz2 /= len2;
      da2 /= len2;
      nextFeed = nextPoint.feed / 60;
    }
    else {
      dx2 = 0;
      dy2 = 0;
      dz2 = 0;
      da2 = 0;
      len2 = 0;
      nextFeed = 0;
    }

    let accel = this.computeMaxAccel(dx1, dy1, dz1, da1);
    let maxFeed = this.computeMaxFeed(dx1, dy1, dz1, da1);
    let curFeed = Math.min(curPoint.feed / 60, maxFeed);
    let endFeed = Math.max(Math.min((dx1*dx2 + dy1*dy2 + dz1*dz2 + da1*da2) * nextFeed, curFeed), 0);

    let {time, feed} = this.computeMoveTime(prevFeed, curFeed, endFeed, len1, accel);
    curPoint.duration = time / 60;

    prevFeed = feed;
    curPoint = nextPoint;
    dx1 = dx2;
    dy1 = dy2;
    dz1 = dz2;
    da1 = da2;
    len1 = len2;
  }

  this.totalTime = 0;
  for (let point of linePoints) {
    point.duration *= TIME_FUDGE_FACTOR_PRECISE;
    point.startTime = this.totalTime;
    this.totalTime += point.duration;
  }
}

} // end of class GCodeParser

function createObjectFromGCode(gcode, generateGeo, machineParams) {
  const parser = new GCodeParser(gcodeHandlers, gcodeModalHandlers, generateGeo, machineParams);
  parser.parseGcode(gcode);

  const data = {
    linePoints: parser.linePoints,
    totalTime: parser.totalTime,
    boundingBox: {
      minX: parser.minX,
      maxX: parser.maxX,
      minY: parser.minY,
      maxY: parser.maxY,
      minZ: parser.minZ,
      maxZ: parser.maxZ,
      minA: parser.flags ? parser.minA : 0,
      maxA: parser.flags ? parser.maxA : 0,
    },
    toolRanges: parser.toolRanges,
    flags: parser.flags,
  }

  return data;
}
