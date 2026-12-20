"use strict";

var simIdx, timefactor = 1,
  simRunning = false, simPaused = false,
  suppressProgress = false, simDragPaused = false;
var simSliderValue = undefined;

var gcodeWorker;
var gcodeObject = false; // represents the loaded gcode. may be a line object or a generic table
// eslint-disable-next-line no-unused-vars
var object; // alias for gcodeObject for backwards compatibility

var simTween = false;
var frameTime = undefined;
var lastToolRange = undefined;

var viewMode = ''; // 'idle', 'sim', 'job'

// if SIM_DISPLAY_TYPE is 0, the current line moves with the cone and the XYZ values are at the bottom
// if SIM_DISPLAY_TYPE is 1, the current line and the XYZ values are at the top left corner
var SIM_DISPLAY_TYPE = 1;

var TOOL_SPIN_RATE = 2; // 2 radians per second

const MIN_ROT_SEGMENT_LENGTH = 10; // 10 mm
const MAX_ROT_SEGMENT_ARC = 10; // 10 degrees
const MIN_ROT_SEGMENTS_RAD = 180 / (MAX_ROT_SEGMENT_ARC * Math.PI); // number of segments per radian

function generateGcodeObject(parsedData, gcode) {
  if (!parsedData) return false;
  const generateGeo = webgl && !disable3Dgcodepreview;
  if (!parsedData.error) {
    try {
      let result;
      if (generateGeo) {
        const gArray = parsedData.gArray;
        const xArray = parsedData.xArray;
        const yArray = parsedData.yArray;
        const zArray = parsedData.zArray;
        const aArray = parsedData.aArray;
        const startArray = parsedData.startArray;

        const positions = [];
        const colors = [];

        const themeColors = Theme.lines;

        let minuteSlices = [];
        let sliceTime = 0;
        let firstIndex = 0;

        let gLast = undefined;
        let xLast = undefined;
        let yLast = undefined;
        let zLast = undefined;
        let aLast = undefined;
        let xCenter = 0;
        let yCenter = 0;
        let zCenter = 0;
        if (rotarySettings.orientation == 'y') {
          xCenter = -rotarySettings.offsetX;
          zCenter = -rotarySettings.offsetZ;
        }
        else {
          yCenter = -rotarySettings.offsetY;
          zCenter = -rotarySettings.offsetZ;
        }
        for (let i = 0; i < parsedData.pointCount; i++) {
          while (startArray[i] >= sliceTime + 1) {
            minuteSlices.push(firstIndex);
            firstIndex = positions.length / 3;
            sliceTime++;
          }
          const g = gArray[i];
          const x = xArray[i];
          const y = yArray[i];
          const z = zArray[i];

          const color = (g == 0 || g == 1 || g == 2) ? themeColors[g] :themeColors[3];

          if (gLast != undefined && gLast != g) {
            // if switching colors, repeat the last point with the new color
            const idx = positions.length - 3;
            positions.push(positions[idx], positions[idx + 1], positions[idx + 2]);
            colors.push(color.R, color.G, color.B);
          }

          if (parsedData.flags.a) {
            const a = aArray[i] * Math.PI / 180;
            if (gLast == undefined) {
              xLast = x;
              yLast = y;
              zLast = z;
              aLast = a;
            }
            const dx = x - xLast;
            const dy = y - yLast;
            const dz = z - zLast;
            const da = a - aLast;
            xLast -=  xCenter;
            yLast -=  yCenter;
            zLast -=  zCenter;
            if (rotarySettings.orientation == 'y') {
              const r = Math.sqrt(Math.max(xLast*xLast + zLast*zLast, x*x + z*z));
              const segCount = gLast == undefined ? 1 : Math.max(1, Math.ceil(Math.abs(da) * Math.max(MIN_ROT_SEGMENTS_RAD, r / MIN_ROT_SEGMENT_LENGTH)));
              for (let j = 1; j <= segCount; j++) {
                const t = j / segCount; // (0..1)
                const x1 = xLast + dx * t;
                const y1 = yLast + dy * t;
                const z1 = zLast + dz * t;
                const a1 = aLast + da * t;
                const s = Math.sin(a1);
                const c = Math.cos(a1);
                const x2 = x1 * c + z1 * s + xCenter;
                const z2 = z1 * c - x1 * s + zCenter;
                positions.push(x2, y1, z2);
                colors.push(color.R, color.G, color.B);
              }
            }
            else {
              const r = Math.sqrt(Math.max(yLast*yLast + zLast*zLast, y*y + z*z));
              const segCount = gLast == undefined ? 1 : Math.max(1, Math.ceil(Math.abs(da) * Math.max(MIN_ROT_SEGMENTS_RAD, r / MIN_ROT_SEGMENT_LENGTH)));
              for (let j = 1; j <= segCount; j++) {
                const t = j / segCount; // (0..1)
                const x1 = xLast + dx * t;
                const y1 = yLast + dy * t;
                const z1 = zLast + dz * t - zCenter;
                const a1 = aLast + da * t;
                const s = Math.sin(a1);
                const c = Math.cos(a1);
                const y2 = y1 * c + z1 * s + yCenter;
                const z2 = z1 * c - y1 * s + zCenter;
                positions.push(x1, y2, z2);
                colors.push(color.R, color.G, color.B);
              }
            }
            xLast = x;
            yLast = y;
            zLast = z;
            aLast = a;
          }
          else {
            positions.push(x, y, z);
            colors.push(color.R, color.G, color.B);
          }
          gLast = g;
        }
        minuteSlices.push(firstIndex, positions.length / 3);

        result = new THREE.Group();

        const geometryGrey = new THREE.BufferGeometry();
        geometryGrey.addAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometryGrey.computeBoundingSphere();

        const materialGrey = new THREE.LineBasicMaterial({
          color: Theme.GREY_LINE_COLOR,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        });
        const lineGrey = new THREE.Line(geometryGrey, materialGrey);
        lineGrey.visible = false;
        result.add(lineGrey);

        const geometryColor = new THREE.BufferGeometry();
        geometryColor.addAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometryColor.addAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        geometryColor.computeBoundingSphere();

        const materialColor = new THREE.LineBasicMaterial({
          vertexColors: THREE.VertexColors,
          transparent: true,
          opacity: 0.8,
        });
        const lineColor = new THREE.Line(geometryColor, materialColor);
        lineColor.geometry.computeBoundingBox();
        result.add(lineColor);

        result.userData.hasGeo = true;
        result.userData.pointCount = parsedData.pointCount;
        result.userData.gArray = parsedData.gArray;
        result.userData.srcArray = parsedData.srcArray;
        result.userData.offsetArray = parsedData.offsetArray;
        result.userData.startArray = parsedData.startArray;
        result.userData.durationArray = parsedData.durationArray;
        result.userData.minuteSlices = minuteSlices;
        result.userData.xArray = parsedData.xArray;
        result.userData.yArray = parsedData.yArray;
        result.userData.zArray = parsedData.zArray;
        result.userData.aArray = parsedData.aArray;
        result.name = 'gcodeobject';
      }
      else {
        result = {userData: {hasGeo: false}};
      }
      result.userData.bbox = {
        min: {x: parsedData.boundingBox.minX, y: parsedData.boundingBox.minY, z: parsedData.boundingBox.minZ, a: parsedData.boundingBox.minA},
        max: {x: parsedData.boundingBox.maxX, y: parsedData.boundingBox.maxY, z: parsedData.boundingBox.maxZ, a: parsedData.boundingBox.maxA},
      };
      if (result.userData.bbox.min.x == undefined || result.userData.bbox.min.x > result.userData.bbox.max.x) {
        result.userData.bbox.min.x = 0;
        result.userData.bbox.max.x = 0;
      }
      if (result.userData.bbox.min.y == undefined || result.userData.bbox.min.y > result.userData.bbox.max.y) {
        result.userData.bbox.min.y = 0;
        result.userData.bbox.max.y = 0;
      }
      if (result.userData.bbox.min.z == undefined || result.userData.bbox.min.z > result.userData.bbox.max.z) {
        result.userData.bbox.min.z = 0;
        result.userData.bbox.max.z = 0;
      }
      if (result.userData.bbox.min.a == undefined || result.userData.bbox.min.a > result.userData.bbox.max.a) {
        result.userData.bbox.min.a = 0;
        result.userData.bbox.max.a = 0;
      }

      result.userData.totalTime = parsedData.totalTime;
      result.userData.preciseEstimate = parsedData.preciseEstimate;
      result.userData.toolRanges = parsedData.toolRanges;
      result.userData.flags = parsedData.flags;
      result.userData.gcode = gcode;
      result.userData.parsedData =parsedData;
      return result;
    }
    catch (ex) {
      parsedData.error = ex.toString();
    }
  }
  printLog("<span class='fg-red'>[ G-code parser ]</span><span class='fg-darkGreen'> G-code Preview failed</span>");
  printLog("<span class='fg-red'>[ G-code parser ]</span><span class='fg-darkGreen'> " + escapeHTML(parsedData.error) + "</span>");
  return false;
}

function regenerateGcodeObject() {
  if (gcodeObject && gcodeObject.userData.hasGeo) {
    disposeGeometryAndRemove(gcodeObject);

    gcodeObject = generateGcodeObject(gcodeObject.userData.parsedData, gcodeObject.userData.gcode);
    object = gcodeObject;
    if (gcodeObject && gcodeObject.userData.hasGeo) {
      scene.add(gcodeObject);
    }
  }
}

function getGcodeLine(pointIndex) {
  const offset = gcodeObject.userData.offsetArray[pointIndex];
  let end = currentGcode.indexOf('\n', offset);
  if (end > offset && currentGcode[end - 1] == '\r') {
    end--;
  }
  return currentGcode.slice(offset, end >= 0 ? end : undefined);
}

function getGcodeLineTime(line) {
  if (gcodeObject && gcodeObject.userData.hasGeo) {
    let i = gcodeObject.userData.lastLineTime;
    if (!i || gcodeObject.userData.srcArray[i] > line) {
      i = 0;
    }

    let last = i;
    for (; i < gcodeObject.userData.pointCount; i++) {
      if (gcodeObject.userData.srcArray[i] > line) {
        break;
      }
      last = i;
    }

    gcodeObject.userData.lastLineTime = last;
    if (line <= gcodeObject.userData.srcArray[last]) {
      return gcodeObject.userData.startArray[last];
    }
    return gcodeObject.userData.totalTime;
  }
  return undefined;
}

function setGcodeSliceMinute(minute) {
  if (gcodeObject && gcodeObject.userData.hasGeo) {
    if (minute == undefined || !viewSettings.xray) {
      gcodeObject.children[1].geometry.setDrawRange(0, Infinity);
      gcodeObject.children[0].visible = false;
    }
    else {
      minute = Math.floor(minute);
      const start = gcodeObject.userData.minuteSlices[Math.max(minute - 1, 0)];
      const end = gcodeObject.userData.minuteSlices[Math.min(minute + 2, gcodeObject.userData.minuteSlices.length - 1)];
      gcodeObject.children[1].geometry.setDrawRange(start, end - start);
      gcodeObject.children[0].visible = true;
    }
    gcodeObject.userData.lastMinute = minute;
  }
}

function parseGcodeInWebWorker(gcode) {
  if (gcodeWorker) {
    gcodeWorker.terminate();
    gcodeWorker = undefined;
  }
  currentGcode = gcode;
  simstop();
  if (gcodeObject && gcodeObject.userData.hasGeo) {
    disposeGeometryAndRemove(gcodeObject);
  }
  gcodeObject = false;
  object = gcodeObject;
  const generateGeo = webgl && !disable3Dgcodepreview;
  gcodeWorker = new Worker('js/3dview/verylitegcodeviewer.js');
  gcodeWorker.addEventListener('message', function(e) {
    if (e.data.progress != undefined) {
      if (generateGeo) {
        $('.3dviewlabel').html(' 3D View (loading, please wait... ' + e.data.progress + '% )')
      }
      else {
        $('#progressbar').data('progress').val(e.data.progress);
      }
      grooveEvents.emit('loadProgress', e.data.progress);
    }
    else {
      gcodeWorker.terminate();
      gcodeWorker = undefined;
      gcodeObject = generateGcodeObject(e.data, gcode);
      object = gcodeObject;
      if (!viewSettings.toolpath) {
        viewSettings.toolpath = true; // // force-show on load
        $('#viewToolpathSetting:checkbox').prop('checked', true);
        saveViewSettings();
      }

      let xmin = 0;
      let ymin = 0;
      let xmax = DEFAULT_GRID_MAXX;
      let ymax = DEFAULT_GRID_MAXY;
      if (gcodeObject) {
        if (generateGeo && gcodeObject.userData.pointCount > 0) {
          scene.add(gcodeObject);
          xmin = gcodeObject.userData.bbox.min.x;
          ymin = gcodeObject.userData.bbox.min.y;
          xmax = gcodeObject.userData.bbox.max.x;
          ymax = gcodeObject.userData.bbox.max.y;
        }

        if (gcode.length > 0) {
          activateContentTab('gcodeviewertab');
        }

        const totalTime = gcodeObject.userData.totalTime;
        if (!isNaN(totalTime)) {
          // output formattedTime to UI here
          const text = "Estimate: " + minToTime(totalTime);
          $('#timeRemaining').html(text);
          updateWidgetState({timeRemaining: text});
          printLog("<span class='fg-darkRed'>[ G-code parser ]</span><span class='fg-darkGreen'> G-code Preview Rendered Successfully: Estimated G-code Run Time: <b>" + minToTime(totalTime) + "</b>")
        }
        else {
          $('#timeRemaining').html("");
          updateWidgetState({timeRemaining: ""});
        }
      }
      else {
        // Didn't get an Object
        activateContentTab('consoletab');
        $('#timeRemaining').html("");
        updateWidgetState({timeRemaining: ""});
      }
      $('#progressbar').data('progress').val(0);
      $('#gcodesent').html("Progress: -");
      updateWidgetState({progress: 0});

      if (webgl) {
        setGridSize(xmin, xmax, ymin, ymax);
        resetView(gcodeObject);
      }

      $('.3dviewicon').removeClass('fa-pulse');
      $('.3dviewlabel').html(' 3D View');
      grooveEvents.emit('loadFinished', !!gcodeObject);
      lastToolRange = undefined;
    }

  }, false);

  let machineParams = {
    xMaxFeed: grblParams.$110 ? parseFloat(grblParams.$110) : undefined,
    yMaxFeed: grblParams.$111 ? parseFloat(grblParams.$111) : undefined,
    zMaxFeed: grblParams.$112 ? parseFloat(grblParams.$112) : undefined,
    aMaxFeed: grblParams.$113 ? parseFloat(grblParams.$113) : undefined,
    xAccel: grblParams.$120 ? parseFloat(grblParams.$120) : undefined,
    yAccel: grblParams.$121 ? parseFloat(grblParams.$121) : undefined,
    aAccel: grblParams.$123 ? parseFloat(grblParams.$123) : undefined,
  };
  if (localStorage.getItem('machineParams') != null) {
    try {
      const settings = JSON.parse(localStorage.getItem('machineParams'));
      machineParams.xMaxFeed = machineParams.xMaxFeed || settings.xMaxFeed;
      machineParams.yMaxFeed = machineParams.yMaxFeed || settings.yMaxFeed;
      machineParams.zMaxFeed = machineParams.zMaxFeed || settings.zMaxFeed;
      machineParams.aMaxFeed = machineParams.aMaxFeed || settings.aMaxFeed;
      machineParams.xAccel = machineParams.xAccel || settings.xAccel;
      machineParams.yAccel = machineParams.yAccel || settings.yAccel;
      machineParams.zAccel = machineParams.zAccel || settings.zAccel;
      machineParams.aAccel = machineParams.aAccel || settings.aAccel;
    }
    // eslint-disable-next-line no-empty
    catch {}
  }
  machineParams.xMaxFeed = machineParams.xMaxFeed || 1000;
  machineParams.yMaxFeed = machineParams.yMaxFeed || 1000;
  machineParams.zMaxFeed = machineParams.zMaxFeed || 1000;
  machineParams.aMaxFeed = machineParams.aMaxFeed || 3600;
  machineParams.xAccel = machineParams.xAccel || 300;
  machineParams.yAccel = machineParams.yAccel || 300;
  machineParams.zAccel = machineParams.zAccel || 300;
  machineParams.aAccel = machineParams.aAccel || 300;
  localStorage.setItem('machineParams', JSON.stringify(machineParams));

  if (laststatus.misc.rotaryAxis != 'a') {
    const xy = laststatus.misc.rotaryAxis;
    machineParams.aMaxFeed = machineParams[xy + 'MaxFeed'];
    machineParams.aAccel = machineParams[xy + 'Accel'];
  }

  gcodeWorker.postMessage({
    data: gcode,
    generateGeo: generateGeo,
    machineParams: machineParams,
  });

  $('#3dviewicon').addClass('fa-pulse');
}

function setViewMode(mode, force) {
  if (viewMode != mode || force) {
    if ((viewMode == 'sim') != (mode == 'sim') || force) {
      if (cone) {
        cone.material.dispose();
        cone.material = new THREE.MeshPhongMaterial({
          color: (mode == 'sim') ? Theme.SIM_CONE_COLOR : Theme.CONE_COLOR,
          specular: (mode == 'sim') ? Theme.SIM_CONE_SPECULAR : Theme.CONE_SPECULAR,
          shininess: 100,
          opacity: 0.8,
          transparent: true
        });

        if (mode != 'sim') {
          cone.position.x = laststatus.machine.position.work.x;
          cone.position.y = laststatus.machine.position.work.y;
          cone.position.z = laststatus.machine.position.work.z;
          cone.position.a = laststatus.machine.position.work.a;
        }
      }
    }

    setGcodeSliceMinute(undefined);
    if (mode != 'sim' && gcodeObject && gcodeObject.userData.hasGeo) {
      gcodeObject.rotation.x = gcodeObject.userData.flags.a ? laststatus.machine.position.work.a * Math.PI / 180 : 0;
    }

    viewMode = mode;
  }
}

function simSpeed(speed) {
  timefactor = speed;
  $('#simspeedval').text(timefactor);

  if (simTween) {
    simTween.timeScale(timefactor);
  }
  simUpdateProgress();
}

function runSimFrom(startindex) {
  activateContentTab('gcodeviewertab');
  if (startindex > 1) {
    for (let i = 0; i < gcodeObject.userData.pointCount; i++) {
      if (gcodeObject.userData.srcArray[i] >= startindex-1) {
        sim(i, true);
        return;
      }
    }
  }
  sim(0, true);
}

function resetConePosition() {
  const idx = Math.max(Math.min(simIdx - 1, gcodeObject.userData.pointCount - 1), 0);
  const posx = gcodeObject.userData.xArray[idx];
  const posy = gcodeObject.userData.yArray[idx];
  const posz = gcodeObject.userData.zArray[idx];
  const posa = gcodeObject.userData.aArray ? gcodeObject.userData.aArray[idx] : 0;

  cone.position.x = posx;
  cone.position.y = posy;
  cone.position.z = posz;
  cone.position.a = posa;
}

function setSimIdx(idx) {
  simIdx = idx;
  if (syncEditorLineFlag && gcodeObject && laststatus.comms.connectionStatus <= 2) {
    if (simIdx >= 0 && simIdx < gcodeObject.userData.pointCount) {
      const srcLine = gcodeObject.userData.srcArray[simIdx];
      syncEditorLine(srcLine + 1);
    }
    else if (simIdx >= gcodeObject.userData.pointCount && gcodeObject.userData.pointCount > 0) {
      const srcLine = gcodeObject.userData.srcArray.at(-1);
      syncEditorLine(srcLine + 2);
    }
  }

  if (gcodeObject && gcodeObject.userData.hasGeo) {
    let minute;
    if (simIdx < 0) {
      minute = undefined;
    }
    else if (simIdx < gcodeObject.userData.pointCount) {
      minute = gcodeObject.userData.startArray[simIdx];
    }
    else {
      minute = gcodeObject.userData.totalTime;
    }
    setGcodeSliceMinute(minute);
  }
}

function sim(fromLine, paused) {
  if (laststatus.comms.connectionStatus > 2) {
    simstop();
    return;
  }

  if (typeof(gcodeObject) == 'undefined' || !gcodeObject || gcodeObject.userData.pointCount == 0) {
    const message = `No Gcode in Preview yet: Please load G-code from the Open G-code button first before running simulation`
    Metro.toast.create(message, null, 3000, 'bg-red');
    simstop();
   return;
  }

  simSliderValue = undefined;
  setSimIdx(fromLine);
  if (SIM_DISPLAY_TYPE == 1) {
    $('#simText').show();
    $('#simText > span').html("");
  }
  else {
    $('#conetext').css('left', "0px").css('top', "0px");
    $('#conetext').show();
  }
  resetConePosition();
  if (!viewSettings.tool) { // force-show
    viewSettings.tool = true;
    cone.visible = true;
    $('#viewToolSetting:checkbox').prop('checked', true);
    saveViewSettings();
  }

  setViewMode('sim');

  $('#runSimBtn').hide();
  $('#simControls').show();
  if (paused) {
    $('#pauseSimBtn').hide();
    $('#resumeSimBtn').show();
  }
  else {
    $('#pauseSimBtn').show();
    $('#resumeSimBtn').hide();
  }

  $('#simBackBtn').attr('disabled', !paused).css('pointer-events', paused ? 'auto' : 'none');
  $('#simForwardBtn').attr('disabled', !paused).css('pointer-events', paused ? 'auto' : 'none');

  simRunning = true;
  simPaused = paused;
  $('#simspeedval').text(timefactor);
  $('#editorContextMenu').hide() // sometimes we launch sim(linenum) from the context menu... close it once running
  runSim(); //kick it off
}

function runSim() {
  // find next line
  let simTimeInSec = 0;
  let resetCone = false;

  let sidx = simIdx;
  for (; sidx < gcodeObject.userData.pointCount; sidx++) {
    let simTimeMins = gcodeObject.userData.durationArray[sidx];
    if (!gcodeObject.userData.preciseEstimate && gcodeObject.userData.gArray[sidx] == 0 && grblParams.$110 != undefined) {
      simTimeMins *= 1000 / parseFloat(grblParams.$110); // adjust rapid speed if it is known
    }
    simTimeInSec += simTimeMins * 60;
    if (simPaused) {
      simTimeInSec = Math.max(simTimeInSec, 0.01); // to prevent the paused tween from completing
      break;
    }
    else if (simTimeInSec > 0.03 * timefactor) { // if the sim is not paused, make sure we accumulate enough moves for 30ms
      break;
    }
    resetCone = true;
  }
  setSimIdx(sidx);

  if (simIdx >= gcodeObject.userData.pointCount) {
    simpause();
    if (simTween)
      simTween.kill();
    resetConePosition();
    simTween = TweenMax.to({x:0}, 0.1, { // create a dummy paused tween
      ease: Linear.easeNone,
      x: 1,
      onComplete: function() {
        simTween = false;
      }
    });
    simTween.pause();
    simUpdateProgress();
    if (SIM_DISPLAY_TYPE == 0) {
      $('#conetext').html(`<span class="tally success drop-shadow">&lt;END&gt;</span>`);
    }
    return;
  }

  if (SIM_DISPLAY_TYPE == 0) {
    const srcLine = gcodeObject.userData.srcArray[simIdx];
    $('#conetext').html(`<span class="tally success drop-shadow">Line ` + (srcLine+1) + ": " + getGcodeLine(simIdx) + `</span>`);
  }

  const posx = gcodeObject.userData.xArray[simIdx];
  const posy = gcodeObject.userData.yArray[simIdx];
  const posz = gcodeObject.userData.zArray[simIdx];
  const posa = gcodeObject.userData.aArray ? gcodeObject.userData.aArray[simIdx] : 0;

  if (simTween)
    simTween.kill();

  if (resetCone) // if we skip lines due to high playback speed, catch up the cone position
    resetConePosition();

  simTween = TweenMax.to(cone.position, simTimeInSec, {
    ease: Linear.easeNone,
    x: posx,
    y: posy,
    z: posz,
    a: posa,
    onComplete: function() {
      simTween = false;
      if (simRunning) {
        setSimIdx(simIdx + 1);
        runSim();
      }
    }
  });
  simTween.timeScale(timefactor);
  if (simPaused) {
    simTween.pause();
    simUpdateProgress();
  }
}

function simpause() {
  simPaused = true;
  $('#pauseSimBtn').hide();
  $('#resumeSimBtn').show();
  $('#simBackBtn').attr('disabled', false).css('pointer-events', 'auto');
  $('#simForwardBtn').attr('disabled', false).css('pointer-events', 'auto');
  if (simTween)
    simTween.pause();
}

function simStepBack() {
  let newIdx = undefined;
  const atEnd = simIdx >= gcodeObject.userData.pointCount;
  let line = atEnd ? gcodeObject.userData.srcArray[gcodeObject.userData.pointCount-1] + 1 : gcodeObject.userData.srcArray[simIdx];
  if (!atEnd && ((simTween && simTween.time() > 0) || (simIdx > 0 && gcodeObject.userData.srcArray[simIdx-1] == line))) {
    // in the middle if a line, go back to the start
    for (let i = atEnd ? gcodeObject.userData.pointCount - 1 : simIdx; i >= 0; i--) {
      const li = gcodeObject.userData.srcArray[i];
      if (li == line)
        newIdx = i;
      else if (li < line)
        break;
    }
  }
  else {
    // already at the start of a line, find a previous line
    for (let i = simIdx - 1; i >= 0; i--) {
      const li = gcodeObject.userData.srcArray[i];
      if (newIdx == undefined) {
        if (li < line) {
          line = li;
          newIdx = i;
        }
      }
      else if (li == line)
        newIdx = i;
      else if (li < line)
        break;
    }
  }

  if (newIdx != undefined) {
    setSimIdx(newIdx);
    if (simTween) {
      simTween.kill();
      simTween = false;
    }
    resetConePosition();
    runSim();
  }
}

function simSetProgress(progress) {
  if (gcodeObject && simRunning && !suppressProgress && progress != simSliderValue) {
    simSliderValue = progress;
    let newIdx;
    let partial = 0;
    if (progress == 0) {
      newIdx = 0;
    }
    else if (progress == 100) {
      newIdx = gcodeObject.userData.pointCount;
    }
    else {
      const time = gcodeObject.userData.totalTime * progress / 100;

      let begin = 0;
      let end = gcodeObject.userData.pointCount;
      while (begin < end) {
        const mid = Math.floor((begin + end) / 2);
        if (gcodeObject.userData.startArray[mid] <= time) {
          begin = mid + 1;
        }
        else {
          end = mid;
        }
      }
      newIdx = begin - 1;
      if (gcodeObject.userData.durationArray[newIdx] > 0) {
        partial = (time - gcodeObject.userData.startArray[newIdx]) / gcodeObject.userData.durationArray[newIdx];
      }
    }
    if (newIdx != undefined) {
      setSimIdx(newIdx);
      if (simTween) {
        simTween.kill();
        simTween = false;
      }
      resetConePosition();
      suppressProgress = true;
      runSim();
      suppressProgress = false;
      if (simTween && partial != undefined)
        simTween.progress(partial);
    }
  }
}

function simUpdateProgress() {
  if (!suppressProgress) {
    let progress = 0;
    if (gcodeObject) {
      if (simIdx >= gcodeObject.userData.pointCount || gcodeObject.userData.totalTime == 0) {
        progress = 100;
      }
      else {
        progress = gcodeObject.userData.startArray[simIdx];
        if (simTween)
          progress += gcodeObject.userData.durationArray[simIdx] * simTween.progress();
        progress = Math.floor(progress * 100 / gcodeObject.userData.totalTime);
      }
    }

    suppressProgress = true;
    $('#simProgress').data('slider').val(progress);
    simSliderValue = progress;
    suppressProgress = false;
  }
}

function simDragStart() {
  simDragPaused = !simPaused;
  simpause();
}

function simDragStop() {
  if (simDragPaused) {
    simDragPaused = false;
    simresume();
  }
}

function simStepForward() {
  if (simIdx >= gcodeObject.userData.pointCount)
    return;

  let newIdx = gcodeObject.userData.pointCount;
  const line = gcodeObject.userData.srcArray[simIdx];
  // find the next line
  for (let i = simIdx + 1; i < gcodeObject.userData.pointCount; i++)
    if (gcodeObject.userData.srcArray[i] > line) {
      newIdx = i;
      break;
    }

  setSimIdx(newIdx);
  if (simTween) {
    simTween.kill();
    simTween = false;
  }
  resetConePosition();
  runSim();
}

function simresume() {
  if (simIdx < gcodeObject.userData.pointCount) {
    simPaused = false;
    $('#pauseSimBtn').show();
    $('#resumeSimBtn').hide();
    $('#simBackBtn').attr('disabled', true).css('pointer-events', 'none');
    $('#simForwardBtn').attr('disabled', true).css('pointer-events', 'none');
    if (simTween)
      simTween.resume();
  }
}

function simstop() {
  if (simTween) {
    simTween.kill();
    simTween = false;
  }
  simIdx = 0;
  simRunning = false;
  simPaused = false;
  $('#runSimBtn').show();
  $('#simControls').hide();

  $('#simspeedval').text(timefactor);
  $('#conetext').hide();
  $('#simText').hide();
  if (SIM_DISPLAY_TYPE == 0)
    $('#gcodesent').html("&nbsp;");
  setViewMode('idle');
}

function simAnimate() {
  const time = Date.now();
  const dt = Math.min(frameTime ? time - frameTime : 0, 0.1);
  frameTime = time;
  let spin = 0;
  if (simRunning && cone) {
    let posx = cone.position.x;
    let posy = cone.position.y;
    let posz = cone.position.z;
    let posa = cone.position.a;
    if (unit == "in") {
      posx /= 25.4;
      posy /= 25.4;
      posz /= 25.4;
    }

    gcodeObject.rotation.x = gcodeObject.userData.flags.a ? posa * Math.PI / 180 : 0;

    if (SIM_DISPLAY_TYPE == 0) {
      const conepos = toScreenPosition(cone, camera)
      const farside = $('#renderArea').offset().left + $('#renderArea').outerWidth()
      const bottomside = $('#renderArea').outerHeight()

      if (conepos.y < 25) {
        conepos.y = 25;
      }
      if (conepos.y > bottomside - 40) {
        conepos.y = bottomside - 40;
      }
      if (conepos.x < 0) {
        conepos.x = 0;
      }

      if (conepos.x > farside - $('#conetext').outerWidth()) {
        conepos.x = farside - $('#conetext').outerWidth();
      }

      $('#conetext').css('left', conepos.x + 'px').css('top', conepos.y - 20 + 'px');
      let coords = "X:" + posx.toFixed(2) + "&nbsp;&nbsp;&nbsp;Y:" + posy.toFixed(2) + "&nbsp;&nbsp;&nbsp;Z:" + posz.toFixed(2);
      if (gcodeObject.userData.flags.a) {
        coords += "&nbsp;&nbsp;&nbsp;A:" + posa.toFixed(2);
      }
      $('#gcodesent').html(coords);
    }
    else {
      let html;
      if (simIdx >= 0 && simIdx < gcodeObject.userData.pointCount) {
        const srcLine = gcodeObject.userData.srcArray[simIdx];
        html = "Line " + (srcLine+1) + ": " + getGcodeLine(simIdx);
      }
      else {
        html = "&lt;END&gt;";
      }
      html += "<br>X:" + posx.toFixed(2) + "&nbsp;&nbsp;&nbsp;Y:" + posy.toFixed(2) + "&nbsp;&nbsp;&nbsp;Z:" + posz.toFixed(2);
      if (gcodeObject.userData.flags.a) {
        html += "&nbsp;&nbsp;&nbsp;A:" + posa.toFixed(2);
      }
      $('#simText > span').html(html);
    }
    if (!simPaused)
      simUpdateProgress();

    if (lastToolRange && simIdx >= lastToolRange.startPoint && simIdx < lastToolRange.endPoint) {
      spin = lastToolRange.direction;
    }
    else {
      for (const range of gcodeObject.userData.toolRanges) {
        if (simIdx >= range.startPoint && simIdx < range.endPoint) {
          lastToolRange = range;
          spin = range.direction;
          break;
        }
      }
    }
  }
  else if (!simRunning && cone && laststatus.machine.overrides.realSpindle != 0) {
    if (laststatus.machine.modals.spindlestate == "M3") {
      spin = 1;
    }
    else if (laststatus.machine.modals.spindlestate == "M4") {
      spin = -1;
    }
  }

  if (spin != 0) {
    cone.rotation.z -= TOOL_SPIN_RATE * spin * dt;
    if (spin < 0 && cone.rotation.z > 2*Math.PI) {
      cone.rotation.z -= 2*Math.PI;
    }
    else if (spin > 0 && cone.rotation.z < 0) {
      cone.rotation.z += 2*Math.PI;
    }
  }

  if (gcodeObject && gcodeObject.userData.flags.a && !simRunning) {
    gcodeObject.rotation.x = laststatus.machine.position.work.a * Math.PI / 180;
  }
}

function toScreenPosition(obj, camera) {
  const vector = new THREE.Vector3(obj.position.x, obj.position.y + 10, obj.position.z + 30);
  const widthHalf = 0.5 * renderer.getContext().canvas.width;
  const heightHalf = 0.5 * renderer.getContext().canvas.height;
  vector.project(camera);
  vector.x = (vector.x * widthHalf) + widthHalf;
  vector.y = -(vector.y * heightHalf) + heightHalf;
  return {
    x: vector.x,
    y: vector.y
  };
}
