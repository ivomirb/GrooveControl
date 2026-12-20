"use strict";

// Global Vars
var scene = true;
var camera, renderer;
var gridsystem = new THREE.Group();
var cone;

var CONE_FACE_COUNT = 8;

var controls;

const DEFAULT_GRID_MAXX = 307;
const DEFAULT_GRID_MAXY = 207;

var gridxmin = 0;
var gridymin = 0;
var gridxmax = DEFAULT_GRID_MAXX;
var gridymax = DEFAULT_GRID_MAXY;

var viewSettings = {grid: true, ruler: true, toolpath: true, xray: false, colorize: false, tool: true, machine: true, heightmap: true};

var workspace = new THREE.Group();
workspace.name = "Workspace"

var machineCoordinateSpace;

function disposeGeometry(obj) {
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) {
    if (obj.material.map) obj.material.map.dispose();
    if (obj.material.normalMap) obj.material.normalMap.dispose();
    if (obj.material.roughnessMap) obj.material.roughnessMap.dispose();
    if (obj.material.displacementMap) obj.material.displacementMap.dispose();
    obj.material.dispose();
  }
  obj.children.forEach((child) => { disposeGeometry(child); });
}

function disposeGeometryAndRemove(obj) {
  disposeGeometry(obj);
  if (obj.parent != undefined)
    obj.parent.remove(obj);
}

function cleanupWorkspace() {
  simstop();

  let obj = workspace.getObjectByName("Scene Lights");
  if (obj) disposeGeometryAndRemove(obj);

  obj = workspace.getObjectByName("Skydome");
  if (obj) disposeGeometryAndRemove(obj);

  obj = workspace.getObjectByName("Simulation Marker");
  if (obj) disposeGeometryAndRemove(obj);

  obj = workspace.getObjectByName("Grid System");
  if (obj) disposeGeometryAndRemove(obj);

  obj = workspace.getObjectByName("Machine Extents");
  if (obj) disposeGeometryAndRemove(obj);
}

function drawWorkspace() {

  const sceneLights = new THREE.Group();

  const light = new THREE.DirectionalLight(0xffffff, 0.8);
  light.position.set(0, 2, 25).normalize();
  light.name = "Light1;"
  sceneLights.add(light);

  const light2 = new THREE.DirectionalLight(0xffffff);
  light2.name = "Light2"
  light2.position.set(-500, -500, 1).normalize();
  sceneLights.add(light2);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1);
  dirLight.color.setHSL(0.1, 1, 0.95);
  dirLight.position.set(-1, 1.75, 1);
  dirLight.position.multiplyScalar(30);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  const d = 50;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.camera.far = 3500;
  dirLight.shadow.bias = -0.0001;
  dirLight.name = "dirLight;"
  sceneLights.add(dirLight);

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
  sceneLights.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.6);
  hemiLight.color.setHSL(Theme.HEMI_LIGHT_COLOR.H, Theme.HEMI_LIGHT_COLOR.S, Theme.HEMI_LIGHT_COLOR.L);
  hemiLight.groundColor.setHSL(0.095, 1, 0.75);
  hemiLight.position.set(0, 50, 0);
  hemiLight.visible = false;
  hemiLight.name = "hemiLight"
  sceneLights.add(hemiLight);

  sceneLights.name = "Scene Lights"
  workspace.add(sceneLights);

  scene.fog = new THREE.Fog(0xffffff, 1, 20000);

  // SKYDOME
  if (!disable3Dskybox) {
    const uniforms = {
      topColor: {
        value: new THREE.Color(Theme.SKY_TOP_COLOR)
      },
      bottomColor: {
        value: new THREE.Color(Theme.SKY_BOTTOM_COLOR)
      },
      offset: {
        value: -63
      },
      exponent: {
        value: 0.71
      }
    };
    uniforms.topColor.value.copy(hemiLight.color);

    scene.fog.color.copy(uniforms.bottomColor.value);

    const vertexShader = document.getElementById('vertexShader').textContent;
    const fragmentShader = document.getElementById('fragmentShader').textContent;

    const skyGeo = new THREE.SphereGeometry(9900, 64, 15);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: vertexShader,
      fragmentShader: fragmentShader,
      uniforms: uniforms,
      side: THREE.DoubleSide
    });

    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.name = "Skydome"
    workspace.add(sky);
  }

  const coneGeo = new THREE.CylinderGeometry(0, 5, 40, CONE_FACE_COUNT, 1, false)
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, 20);

  cone = new THREE.Mesh(coneGeo, new THREE.MeshPhongMaterial({
    color: Theme.CONE_COLOR,
    specular: Theme.CONE_SPECULAR,
    shininess: 100,
    opacity: 0.8,
    transparent: true
  }));

  cone.position.x = 0;
  cone.position.y = 0;
  cone.position.z = 0;
  cone.castShadow = false;
  cone.visible = viewSettings.tool;
  cone.name = "Simulation Marker"
  workspace.add(cone)

  gridsystem.name = "Grid System"
  workspace.add(gridsystem);
  redrawGrid(getSettingString('unitsMode') == "in");

  const machineBoxVerts = [ // unit cube
    0, 0, 0, 0, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 1, 1, 0, 1, 0,
    0, 1, 0, 0, 0, 0,
    0, 0, 0, 1, 0, 0,
    0, 0, 1, 1, 0, 1,
    0, 1, 1, 1, 1, 1,
    0, 1, 0, 1, 1, 0,
    1, 0, 0, 1, 0, 1,
    1, 0, 1, 1, 1, 1,
    1, 1, 1, 1, 1, 0,
    1, 1, 0, 1, 0, 0,
  ];

  const machineBoxMaterial = new THREE.LineBasicMaterial({
    color: 0x888888,
    transparent: true,
    opacity: 0.3
  });
  const machineBoxGeo = new THREE.BufferGeometry();
  machineBoxGeo.setAttribute('position', new THREE.Float32BufferAttribute( machineBoxVerts, 3));
  machineCoordinateSpace = new THREE.LineSegments(machineBoxGeo, machineBoxMaterial);
  machineCoordinateSpace.name = "Machine Extents";
  machineCoordinateSpace.visible = viewSettings.machine;
  machineCoordinateSpace.material.visible = false; // make the material invisible until the box size is computed
  workspace.add(machineCoordinateSpace);
  updateMachineCoordinates();

  scene.add(workspace)
}

function setGridSize(xmin, xmax, ymin, ymax) {
  // Make sure 0,0 is included because it is the starting point of the rulers
  xmin = Math.min(xmin, 0);
  xmax = Math.max(xmax, 0);
  ymin = Math.min(ymin, 0);
  ymax = Math.max(ymax, 0);

  // Make sure the size is at least 100 mm and 4 inches for good looking rulers
  if (xmax - xmin < 110) {
    const d = (110 - (xmax - xmin)) / 2;
    xmin -= d;
    xmax += d;
  }

  if (ymax - ymin < 110) {
    const d = (110 - (ymax - ymin)) / 2;
    ymin -= d;
    ymax += d;
  }

  gridxmin = xmin;
  gridxmax = xmax;
  gridymin = ymin;
  gridymax = ymax;

  redrawGrid(getSettingString('unitsMode') == "in");
}

function redrawGrid(inches) {
  const xmin = gridxmin;
  const xmax = gridxmax;
  const ymin = gridymin;
  const ymax = gridymax;

  while (gridsystem.children.length > 0) {
    disposeGeometryAndRemove(gridsystem.children[0]);
  }

  const axesgrp = new THREE.Object3D();
  axesgrp.name = "Axes Markers"

  const offset = 5
  const size = 5

  // add axes labels
  const xlbl = makeTextSprite({
    x: xmax + offset,
    y: 0,
    z: 0,
    text: "X",
    color: Theme.X_RULER_LABEL_COLOR,
    size: size
  });
  const ylbl = makeTextSprite({
    x: 0,
    y: ymax + offset,
    z: 0,
    text: "Y",
    color: Theme.Y_RULER_LABEL_COLOR,
    size: size
  });


  axesgrp.add(xlbl);
  axesgrp.add(ylbl);

  const materialX = new THREE.LineBasicMaterial({
    color: Theme.X_AXIS_LINE_COLOR
  });

  const materialY = new THREE.LineBasicMaterial({
    color: Theme.Y_AXIS_LINE_COLOR
  });

  const geometryX = new THREE.Geometry();
  geometryX.vertices.push(
    new THREE.Vector3(-0.1, 0, 0),
    new THREE.Vector3(-0.1, ymax, 0)
  );

  const geometryY = new THREE.Geometry();
  geometryY.vertices.push(
    new THREE.Vector3(0, -0.1, 0),
    new THREE.Vector3(xmax, -0.1, 0)
  );

  const line1 = new THREE.Line(geometryX, materialY);
  const line2 = new THREE.Line(geometryY, materialX);
  axesgrp.add(line1);
  axesgrp.add(line2);

  const vertices10 = [];
  const vertices100 = [];

  const scale = inches ? 25.4/5 : 10;
  const major = inches ? 5 : 10;
  const ixmin = Math.ceil(xmin / scale);
  const ixmax = Math.floor(xmax / scale);
  const iymin = Math.ceil(ymin / scale);
  const iymax = Math.floor(ymax / scale);

  for (let i = ixmin; i <= ixmax; i++) {
    const x = i * scale;
    if (i % major == 0) {
      vertices100.push(x, ymin, 0, x, ymax, 0);
    }
    else {
      vertices10.push(x, ymin, 0, x, ymax, 0);
    }
  }

  for (let i = iymin; i <= iymax; i++) {
    const y = i * scale;
    if (i % major == 0) {
      vertices100.push(xmin, y, 0, xmax, y, 0);
    }
    else {
      vertices10.push(xmin, y, 0, xmax, y, 0);
    }
  }

  const material10 = new THREE.LineBasicMaterial({
    color: Theme.GRID_STEP_10_COLOR,
    opacity: Theme.GRID_STEP_10_OPACITY,
    transparent: true
  });

  const geometry10 = new THREE.BufferGeometry();
  geometry10.setAttribute('position', new THREE.Float32BufferAttribute( vertices10, 3));

  const grid10 = new THREE.LineSegments(geometry10, material10);
  grid10.receiveShadow = false;
  grid10.name = "GridHelper10";

  const material100 = new THREE.LineBasicMaterial({
    color: Theme.GRID_STEP_100_COLOR,
    opacity: Theme.GRID_STEP_100_OPACITY,
    transparent: true
  });

  const geometry100 = new THREE.BufferGeometry();
  geometry100.setAttribute('position', new THREE.Float32BufferAttribute( vertices100, 3));

  const grid100 = new THREE.LineSegments(geometry100, material100);
  grid100.receiveShadow = false;
  grid100.name = "GridHelper100";

  const grid = new THREE.Group();
  grid.name = "Grid";
  grid.visible = viewSettings.grid;
  grid.add(grid10);
  grid.add(grid100);
  grid.add(axesgrp);
  gridsystem.add(grid);

  const ruler = drawRuler(xmin, xmax, ymin, ymax, inches);
  ruler.name = "Ruler";
  ruler.visible = viewSettings.ruler;
  gridsystem.add(ruler);
}

function init3D() {

  if (webgl) {
    printLog("<span class='fg-darkRed'>[ 3D Viewer ] </span><span class='fg-green'>WebGL Support found! success: this application will work optimally on this device!</span>")
    renderer = new THREE.WebGLRenderer({
      autoClearColor: false,
      autoClear: false,
      antialias: true,
      preserveDrawingBuffer: false,
      alpha: false
    });
    // ThreeJS Render/Control/Camera
    scene = new THREE.Scene();
    scene.background = new THREE.Color(Theme.SCENE_BACKGROUND_COLOR);
    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 20000);
    camera.position.z = 295;
    camera.up = new THREE.Vector3(0, 0, 1);

    $('#renderArea').append(renderer.domElement);
    renderer.setClearColor(0xffffff, 1); // Background color of viewer = transparent
    renderer.clear();

    const sceneWidth = document.getElementById('renderArea').offsetWidth;
    const sceneHeight = document.getElementById('renderArea').offsetHeight;
    renderer.setSize(sceneWidth, sceneHeight);
    camera.aspect = sceneWidth / sceneHeight;
    camera.updateProjectionMatrix();

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0); // view direction perpendicular to XY-plane
    setViewControls(viewerOrbitButton);
    controls.enableRotate = true;
    controls.enableZoom = true; // optional
    controls.maxDistance = 8000; // limit max zoom out
    controls.enableKeys = false; // Disable Keyboard on canvas

    // keep tracking the mouse if it leaves the viewport
    renderer.domElement.addEventListener('pointerdown', (event) => {
      renderer.domElement.setPointerCapture(event.pointerId);
    });
    renderer.domElement.addEventListener('pointerup', (event) => {
      renderer.domElement.releasePointerCapture(event.pointerId);
    });

    drawWorkspace();

    readViewSettings();

    setTimeout(function() {
      resetView();
      animate();
    }, 0)

    // The viewport doesn't resize if it is hidden.
    // The observer forces an update when the viewport becomes visible.
    const observer = new ResizeObserver(fixRenderSize);
    observer.observe(document.getElementById('renderArea'));
  }
  else if (disable3Dviewer) {
    printLog("<span class='fg-darkRed'>[ 3D Viewer ]</span> <span class='fg-green'>The 3D Viewer is disabled. You can turn it on from the settings if your computer supports WebGL.</span>")
  }
  else {
    printLog("<span class='fg-red'>[ ERROR ]</span> <span class='fg-darkRed'>No WebGL Support found on this computer! Disabled 3D Viewer - Sorry!</span>")
    printLog("<span class='fg-red'>[ ERROR ]</span> <span class='fg-darkRed'>" + getWebGLErrorMessage() + "</span>")
  }
}

function setViewControls(orbitButton) {
  if (controls) {
    if (orbitButton == "left") {
      controls.mouseButtons = {ORBIT: THREE.MOUSE.LEFT, ZOOM: THREE.MOUSE.MIDDLE, PAN: THREE.MOUSE.RIGHT };
    }
    else {
      controls.mouseButtons = {ORBIT: THREE.MOUSE.MIDDLE, ZOOM: false, PAN: THREE.MOUSE.RIGHT };
    }
  }
}

function animate() {
  camera.updateMatrixWorld();
  simAnimate()
  toolAnimate();

  // Limited FPS https://stackoverflow.com/questions/11285065/limiting-framerate-in-three-js-to-increase-performance-requestanimationframe
  setTimeout(function() {
    requestAnimationFrame(animate);
  }, 60);

  renderer.render(scene, camera);
}

var previousCenter = undefined;
var previousMaxLen = undefined;

function viewExtents(objecttosee, force) {
  if (objecttosee) {
    const helper = new THREE.BoxHelper(objecttosee);
    helper.update();
    const box3 = new THREE.Box3();
    box3.setFromObject(helper);
    const minx = box3.min.x;
    const miny = box3.min.y;
    const maxx = box3.max.x;
    const maxy = box3.max.y;
    const minz = box3.min.z;
    const maxz = box3.max.z;

    const lenx = maxx - minx;
    const leny = maxy - miny;
    const lenz = maxz - minz;
    const centerx = minx + (lenx / 2);
    const centery = miny + (leny / 2);
    const centerz = minz + (lenz / 2);

    const maxlen = Math.max(lenx, leny, lenz, 10);
    const target = new THREE.Vector3(centerx, centery, centerz);

    if (!force && previousCenter) {
      if (previousMaxLen >= maxlen * 0.9 && previousMaxLen <= maxlen * 1.1) { // the size is within 90% and 110% of the previous size
        const dx = centerx - previousCenter.x;
        const dy = centery - previousCenter.y;
        const dz = centerz - previousCenter.z;
        if (Math.sqrt(dx*dx + dy*dy + dz*dz) < previousMaxLen * 0.05) { // the center is within 5% of the previous size
          previousMaxLen = maxlen;
          previousCenter = {x:centerx, y:centery, z:centerz};
          return; // the new bounds are similar => don't reset the viewport
        }
      }
    }

    previousMaxLen = maxlen;
    previousCenter = {x:centerx, y:centery, z:centerz};

    // place the camera at an angle looking at the target
    camera.position.set(centerx - maxlen*0.33, centery - maxlen*1.33, centerz + maxlen*0.75);
    camera.fov = 30; // degrees
    camera.lookAt(target);
    camera.rotation.set(0, 0, 0);
    camera.updateProjectionMatrix();

    controls.target = target;
    controls.update();
  }
}

function makeTextSprite(options) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const textHeight = 100;
  let actualFontSize = options.size || 10;

  const txt = options.text;
  const font = "normal " + textHeight + "px Impact, ViewportFallbackFont";

  context.font = font;
  const metrics = context.measureText(txt);
  const textWidth = metrics.width;

  canvas.width = textWidth;
  canvas.height = textHeight;
  context.font = font; // resizing the canvas resets the font
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = options.color;

  context.fillText(txt, textWidth / 2, textHeight / 2);

  const texture = new THREE.Texture(canvas);
  texture.needsUpdate = true;
  texture.minFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    // useScreenCoordinates: false,
    transparent: true,
    opacity: Theme.SPRITE_OPACITY,
    alphaTest: 0.1,
  });
  material.transparent = true;
  const textObject = new THREE.Object3D();
  textObject.position.x = options.x;
  textObject.position.y = options.y;
  textObject.position.z = options.z;
  const sprite = new THREE.Sprite(material);
  textObject.textHeight = actualFontSize;
  textObject.textWidth = (textWidth / textHeight) * textObject.textHeight;
  sprite.scale.set(textWidth / textHeight * actualFontSize, actualFontSize, 1);

  textObject.add(sprite);

  return textObject;
}

function fixRenderSize() {
  if (renderer) {
    setTimeout(function() {
      const sceneWidth = document.getElementById('renderArea').offsetWidth;
      const sceneHeight = document.getElementById('renderArea').offsetHeight;
      if (sceneWidth > 0 && sceneHeight > 0) {
        renderer.setSize(sceneWidth, sceneHeight);
        camera.aspect = sceneWidth / sceneHeight;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      }
    }, 0);
  }
}

function resetView(object, force) {
  if (object && object.userData.pointCount > 1) {
    viewExtents(object, force);
  }
  else {
    viewExtents(gridsystem, force);
  }
}

function updateMachineCoordinates() {
  if (!machineCoordinateSpace) return;
  const limits = computeMachineLimits(0);
  const sizeX = Math.max(limits.maxX - limits.minX, 0.001);
  const sizeY = Math.max(limits.maxY - limits.minY, 0.001);
  const sizeZ = Math.max(limits.maxZ - limits.minZ, 0.001);

  if (laststatus.comms.connectionStatus < 2) {
    // if the box is invalid, just make it default size and hide the material
    machineCoordinateSpace.position.set(0, 0, 0);
    machineCoordinateSpace.scale.set(1, 1, 1);
    machineCoordinateSpace.material.visible = false;
  }
  else {
    machineCoordinateSpace.position.set(
      limits.minX - laststatus.machine.position.offset.x,
      limits.minY - laststatus.machine.position.offset.y,
      limits.minZ - laststatus.machine.position.offset.z);
    machineCoordinateSpace.scale.set(sizeX, sizeY, sizeZ);
    machineCoordinateSpace.material.visible = true;
  }
}

function readViewSettings() {
/* decided to make the settings non-persistent
  if (localStorage.getItem('viewSettings')) {
    const settings = JSON.parse(localStorage.getItem('viewSettings'));
    if (settings != undefined) {
      for (let prop in settings) {
        if (prop in viewSettings && typeof(settings[prop]) == typeof(viewSettings[prop]))
          viewSettings[prop] = settings[prop];
      }
    }
  }
*/
  $('#viewGridSetting:checkbox').prop('checked', viewSettings.grid);
  $('#viewRulerSetting:checkbox').prop('checked', viewSettings.ruler);
  $('#viewToolpathSetting:checkbox').prop('checked', viewSettings.toolpath);
  $('#viewToolpathXraySetting:checkbox').prop('checked', viewSettings.xray);
  $('#viewToolpathColorizeSetting:checkbox').prop('checked', viewSettings.colorize);
  $('#viewToolSetting:checkbox').prop('checked', viewSettings.tool);
  $('#viewMachineSetting:checkbox').prop('checked', viewSettings.machine);
  $('#viewHeightmapSetting:checkbox').prop('checked', viewSettings.heightmap);

  updateViewSettings();
}

function saveViewSettings() {
/* decided to make the settings non-persistent
  localStorage.setItem('viewSettings', JSON.stringify(viewSettings));
*/
}

function changeViewSettings() {
  viewSettings.grid = $('#viewGridSetting').is(':checked');
  viewSettings.ruler = $('#viewRulerSetting').is(':checked');
  viewSettings.toolpath = $('#viewToolpathSetting').is(':checked');
  viewSettings.xray = $('#viewToolpathXraySetting').is(':checked');
  viewSettings.colorize = $('#viewToolpathColorizeSetting').is(':checked');
  viewSettings.tool = $('#viewToolSetting').is(':checked');
  viewSettings.machine = $('#viewMachineSetting').is(':checked');
  viewSettings.heightmap = $('#viewHeightmapSetting').is(':checked');
  saveViewSettings();
  updateViewSettings();
}

function updateViewSettings() {
  if (scene) {
    if (gcodeObject && gcodeObject.userData.hasGeo) {
      gcodeObject.visible = viewSettings.toolpath;
      setGcodeSliceMinute(gcodeObject.userData.lastMinute);
    }

    if (cone) {
      cone.visible = viewSettings.tool;
    }

    const grid = scene.getObjectByName("Grid");
    if (grid) {
      grid.visible = viewSettings.grid;
    }

    const ruler = scene.getObjectByName("Ruler");
    if (ruler) {
      ruler.visible = viewSettings.ruler;
    }

    if (machineCoordinateSpace) {
      machineCoordinateSpace.visible = viewSettings.machine;
    }

    const heightmap = scene.getObjectByName("Heightmap");
    if (heightmap) {
      heightmap.visible = viewSettings.heightmap;
    }
  }

  $('.toolpath-setting').prop('disabled', !viewSettings.toolpath);
  enableViaClass($('.toolpath-setting'), viewSettings.toolpath);
}
