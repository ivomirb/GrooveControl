// grblSender.js handles communication with the grbl controller, as well as core functions like running, pausing, stopping

// System dependencies
import _ from 'lodash';
import multer from 'multer';
import zlib from 'node:zlib';

import {
  ReadlineParser
} from '@serialport/parser-readline'


// App dependencies
import * as grblStrings from './grblStrings.js';

import {
  debug_log,
  status,
  config,
  persistentConfig,
  savePersistentConfig,
} from './core.js';

import {
  jogWindowProgress
} from './jogWindowAPI.js';

import {
  app,
  serverEmit,
  serverEmitApp,
  serverEmitOutput,
  serverEvents,
} from './server.js';

import {
  closePort,
  portEvents,
} from './grblPort.js';


// Globals variables
var port;
var connectionCancelToken;

// Status parsing
var oldPinsList;
var grblStatusLoop;
var statusScaleXYZ = 1;
var statusScaleA = 1;

// Queue
var gcodeQueue = [];
var gcodeQueueLines = [];
var queuePointer = 0;
var queueCounterLoop;
const sentBuffer = [];

// Job info
var jobStatusInternal = 0; // 0 - no job, 1 - running, 2 - jog job running, 3 - wait for idle, 4 - jog job waiting for idle
var jobStatusData = undefined;
var jobCompletedMsg = ""; // message sent when job is done
var pendingJobCallbacks = [];
var currentGcode = ""; // the gcode for the current job
var currentGcodeCrc = undefined;
var currentGcodeName = undefined;
var pendingStop = 0; // 0 - no stop, 1 - just issued (ignore next status), 2 - waiting for idle or hold:0
var pendingStopTimeout = undefined;
var finalizeStopCallback = undefined;
const finalizeStopStates = ["Idle", "Alarm", "Hold:0", "Door:0", "Door:1"]; // stop is complete if one of these states is reached
var rotaryAxis;
var rotaryAxisUpper;

const GRBL_RX_BUFFER_SIZE = 127;
const GRBLHAL_RX_BUFFER_SIZE = 1023;
var rxBufferSize = GRBL_RX_BUFFER_SIZE;

var fluidncConfig = "";

var analogJogState = 0; // 0 - none, 1 - jogging, 2 - stopping (waiting for OK to send stop), 3 - stopped, attempting to continue queue
var analogJogType = ""; // valid only if analogJogState=1
var analogJogPosition = undefined;
var analogJogSettings = undefined;
var analogJogDir = undefined;
var analogJogOkTimeout = undefined;
var analogJogDeadzone = {x: 0, y: 0};

var mpgJogState = 0; // 0 - none, 1 - at least one command is posted, 2 - at least one command is accepted
var mpgJogSettings = null;
var mpgJogValue = undefined;

const memoryStorage = multer.memoryStorage();

// Parses Grbl status report: <Idle|MPos:0.000,0.000,0.000,0.000|Bf:100,1022|FS:0,0|Pn:XYZP|WCO:10.000,10.000,0.000,-10.000>
function parseStatusReport(data) {
  const state = data.substring(1, data.search(/,|\||>/));
  status.comms.runStatus = state;
  if (state == "Idle") {
    if (jobStatusInternal >= 3 && Date.now() > jobStatusData.startTime + 100) {
      finalizeJob(true); // Idle after at least 100ms after the "ok" for the last line, declare the job as done
    }
    if (status.comms.connectionStatus == 5) {
      status.comms.connectionStatus = 2;
    }
  }
  else if (state == "Alarm" && status.comms.connectionStatus >= 2) {
    status.comms.connectionStatus = 5;
  }
  else if (state == "Hold:0") {
    pause();
  }

  let offsetChanged = false;

  // Extract work offset (for Grbl > 1.1 only!)
  const startWCO = data.search(/wco:/i) + 4;
  if (startWCO > 4) {
    const wcoLen = data.substr(startWCO).search(/>|\|/);
    const wcoArray = data.substr(startWCO, wcoLen).split(',', 4).map((x) => parseFloat(x));

    let xOffset = wcoArray[0] * statusScaleXYZ;
    let yOffset = wcoArray[1] * statusScaleXYZ;
    let zOffset = wcoArray[2] * statusScaleXYZ;
    let aOffset = 0;
    if (rotaryAxis == 'a') {
      aOffset = wcoArray.length > 3 ? wcoArray[3] *statusScaleA : 0;
    }
  else if (rotaryAxis == 'x') {
      aOffset = xOffset;
      xOffset = 0;
    }
    else if (rotaryAxis == 'y') {
      aOffset = yOffset;
      yOffset = 0;
    }

    const offset1 = {...status.machine.position.offset};
    status.machine.position.offset.x = parseFloat(xOffset.toFixed(config.posDecimals));
    status.machine.position.offset.y = parseFloat(yOffset.toFixed(config.posDecimals));
    status.machine.position.offset.z = parseFloat(zOffset.toFixed(config.posDecimals));
    status.machine.position.offset.a = parseFloat(aOffset.toFixed(config.posDecimals));
    const offset2 = status.machine.position.offset;
    offsetChanged = (offset1.x != offset2.x || offset1.y != offset2.y || offset1.z != offset2.z || offset1.a != offset2.a);
  }

  // Extract wPos/mPos (for Grbl > 1.1 only!)
  const startWPos = data.search(/wpos:/i) + 5;
  const startMPos = data.search(/mpos:/i) + 5;
  const isMPos = startMPos > 5;
  const startPos = isMPos ? startMPos : startWPos;

  const work0 = {...status.machine.position.work};
  if (startPos > 5) {
    const posLen = data.substr(startPos).search(/>|\|/);
    const posArray = data.substr(startPos, posLen).split(',', 4).map((x) => parseFloat(x));

    status.machine.has4thAxis = posArray.length > 3;

    let xPos = posArray[0] * statusScaleXYZ;
    let yPos = posArray[1] * statusScaleXYZ;
    let zPos = posArray[2] * statusScaleXYZ;
    let aPos = 0;
    if (rotaryAxis == 'a') {
      aPos = status.machine.has4thAxis ? posArray[3] * statusScaleA : 0;
    }
    else if (rotaryAxis == 'x') {
      aPos = xPos;
      xPos = 0;
    }
    else if (rotaryAxis == 'y') {
      aPos = yPos;
      yPos = 0;
    }

    if (isMPos) {
      //If the status includes machine coordinates, subtract the offset to convert to work space
      xPos -= status.machine.position.offset.x;
      yPos -= status.machine.position.offset.y;
      zPos -= status.machine.position.offset.z;
      aPos -= status.machine.position.offset.a;
    }

    status.machine.position.work.x = parseFloat(xPos.toFixed(config.posDecimals));
    status.machine.position.work.y = parseFloat(yPos.toFixed(config.posDecimals));
    status.machine.position.work.z = parseFloat(zPos.toFixed(config.posDecimals));
    status.machine.position.work.a = parseFloat(aPos.toFixed(config.posDecimals));
  }

  if (offsetChanged) {
    status.machine.position.display.x = status.machine.position.work.x;
    status.machine.position.display.y = status.machine.position.work.y;
    status.machine.position.display.z = status.machine.position.work.z;
    status.machine.position.display.a = status.machine.position.work.a;
  }
  else {
    // If the offset is the same, move the display position half-way towards the current position.
    // This will create a half-way frame for smoother animation
    status.machine.position.display.x = (work0.x + status.machine.position.work.x) / 2;
    status.machine.position.display.y = (work0.y + status.machine.position.work.y) / 2;
    status.machine.position.display.z = (work0.z + status.machine.position.work.z) / 2;
    status.machine.position.display.a = (work0.a + status.machine.position.work.a) / 2;
  }

  // Extract override values (for Grbl > v1.1 only!)
  const startOv = data.search(/ov:/i) + 3;
  if (startOv > 3) {
    const ov = data.replace(">", "").substr(startOv).split(/,|\|/, 3);
    if (Array.isArray(ov)) {
      if (ov[0]) {
        status.machine.overrides.feedOverride = parseInt(ov[0]);
      }
      if (ov[1]) {
        status.machine.overrides.rapidOverride = parseInt(ov[1]);
      }
      if (ov[2]) {
        status.machine.overrides.spindleOverride = parseInt(ov[2]);
      }
    }
  }
  // Extract realtime Feed and Spindle (for Grbl > v1.1 only!)
  const startFS = data.search(/\|FS:/i) + 4;
  if (startFS > 4) {
    const fs = data.replace(">", "").substr(startFS).split(/,|\|/);
    if (Array.isArray(fs)) {
      if (fs[0]) {
        status.machine.overrides.realFeed = parseFloat(fs[0]) * statusScaleXYZ;
      }
      if (fs[1]) {
        status.machine.overrides.realSpindle = parseInt(fs[1]);
      }
    }
  }

  // Extract realtime feed (if variable spindle is disabled)
  const startF = data.search(/\|F:/i) + 3;
  if (startF > 3) {
    const f = data.replace(">", "").substr(startF).split(/,|\|/);
    if (Array.isArray(f)) {
      if (f[0]) {
        status.machine.overrides.realFeed = parseFloat(f[0]) * statusScaleXYZ;
      }
    }
  }

  // Extract Pin Data
  const startPin = data.search(/Pn:/i) + 3;
  let pins;
  if (startPin > 3) {
    const pinsdata = data.replace(">", "").replace("\r", "").substr(startPin).split(/,|\|/, 1);
    pins = pinsdata[0].split('')
    status.machine.inputs = pins;
    if (!_.isEqual(pins, oldPinsList)) {
      if (pins.includes('H') && !pins.includes('D')) {
        // pause
        pause();
        serverEmitOutput({
          command: '[external from hardware]',
          response: "Groove Control received a FEEDHOLD notification from Grbl: This could be due to someone pressing the HOLD button (if connected)",
          type: 'info'
        });
      } // end if HOLD

      if (pins.includes('D')) {
        // pause
        pause();
      }

      if (pins.includes('R')) {
        // abort
        stop('abort');
        serverEmitOutput({
          command: '[external from hardware]',
          response: "Groove Control received a RESET/ABORT notification from Grbl: This could be due to someone pressing the RESET/ABORT button (if connected)",
          type: 'info'
        });
      } // end if ABORT

      if (pins.includes('S')) {
        // abort
        unpause();
        serverEmitOutput({
          command: '[external from hardware]',
          response: "Groove Control received a CYCLESTART/RESUME notification from Grbl: This could be due to someone pressing the CYCLESTART/RESUME button (if connected)",
          type: 'info'
        });
      } // end if RESUME/START
    }
  }
  else {
    status.machine.inputs = [];
  }
  oldPinsList = pins;
  // Extract Buffer Data
  const startBuf = data.search(/Bf:/i) + 3;
  if (startBuf > 3) {
    const buffer = data.replace(">", "").replace("\r", "").substr(startBuf).split(/,|\|/, 2);
    // debug_log("BUF: " + JSON.stringify(buffer, null, 2));
    status.machine.firmware.buffer = buffer;
  }
  else {
    status.machine.firmware.buffer = [];
  }

  if (mpgJogState == 2) {
    if (Date.now() >= mpgJogSettings.timeout) {
      mpgJogState = 0;
    }
    else if ((status.comms.runStatus == "Idle" || status.comms.runStatus == "Jog") && mpgJogSettings.count > 0) {
      sendMpgJogCommand();
    }
    else if (status.comms.runStatus == "Idle" && mpgJogSettings.count == 0) {
      mpgJogState = 0;
    }
  }

  if (pendingStop == 1) {
    pendingStop = 2;
  }
  else if (pendingStop == 2 && finalizeStopStates.includes(state)) {
    finalizeStop();
  }
}

const coordinateSysCommands = ["G54", "G55", "G56", "G57", "G58", "G59"];
const planeCommands = ["G17", "G18", "G19"];
const distanceModeCommands = ["G90", "G91"];
const feedrateModeCommands = ["G93", "G94"];
const unitModeCommands = ["G20", "G21"];
const tloModeCommands = ["G49", "G43.1"];
const spindleStateCommands = ["M3", "M4", "M5"];
const coolantStateCommands = ["M7", "M8", "M9"];

// Parses the Grbl modal status: [GC:G0 G54 G17 G21 G90 G94 M5 M9 T0 F0 S0]
function parseModals(data) {
  // as per https://github.com/gnea/grbl/wiki/Grbl-v1.1-Commands#g---view-gcode-parser-state
  // The shown g-code are the current modal states of Grbl's g-code parser.
  // This may not correlate to what is executing since there are usually
  // several motions queued in the planner buffer.

  data = data.split(/:|\[|\]/)[2].split(" ")

  for (let i = 0; i < data.length; i++) {

    if (coordinateSysCommands.includes(data[i])) {
      status.machine.modals.coordinatesys = data[i]; // handle G54, G55, G56, G57, G58, G59
    }

    if (planeCommands.includes(data[i])) {
      status.machine.modals.plane = data[i]; // handle G17, G18, G19
    }

    if (distanceModeCommands.includes(data[i])) {
      status.machine.modals.distancemode = data[i]; // handle G90, G91
    }

    if (data[i] == "G91.1") {
      status.machine.modals.arcdistmode = data[i];
    }

    if (feedrateModeCommands.includes(data[i])) {
      status.machine.modals.feedratemode = data[i]; // handle G93, G94
    }

    if (unitModeCommands.includes(data[i])) {
      status.machine.modals.unitsmode = data[i]; // handle G20, G21
    }

    //   status.machine.modals.radiuscomp = "G40"; // G40
    if (data[i] == "G40") {
      status.machine.modals.radiuscomp = data[i];
    }

    if (tloModeCommands.includes(data[i])) {
      status.machine.modals.tlomode = data[i]; // handle G49, G43.1
    }

    if (spindleStateCommands.includes(data[i])) {
      status.machine.modals.spindlestate = data[i]; // handle M3, M4, M5
    }

    if (coolantStateCommands.includes(data[i])) {
      status.machine.modals.coolantstate = data[i]; // handle M7, M8, M9
    }
  }
}

// Parses the version string: [VER:1.1f.20260908:minimill]
function parseVersion(data) {
  const parts = data.split(/:|\]/);
  // Extracting the full version (1.1f)
  const versionParts = parts[1].split('.');
  const version = versionParts[0] + '.' + versionParts[1];
  // Extracting the date (.20260908)
  const date = versionParts[2];

  status.machine.firmware.version = version;
  status.machine.firmware.date = date;
  status.machine.name = parts[2].toLowerCase();
}

// Parses the options: [OPT:VNMGZH,35,255,58]
function parseOptions(data) {
  const grblOpts = data.substr(5).split(/,|\]/);
  const featuresStr = grblOpts[0];
  status.machine.firmware.blockBufferSize = grblOpts[1];
  status.machine.firmware.rxBufferSize = grblOpts[2];
  if (status.machine.firmware.rxBufferSize > 0) {
    rxBufferSize = status.machine.firmware.rxBufferSize - 1;
  }

  let features = [];

  for (let i = 0; i < featuresStr.length; i++) {
    features.push(featuresStr[i]);
    switch (featuresStr[i]) {
      case 'Q':
        debug_log('SPINDLE_IS_SERVO Enabled')
        //
        break;
      case 'V': // Variable spindle enabled
        debug_log('Variable spindle enabled')
        //
        break;
      case 'N': // Line numbers enabled
        debug_log('Line numbers enabled')
        //
        break;
      case 'M': // Mist coolant enabled
        debug_log('Mist coolant enabled')
        //
        break;
      case 'C': // CoreXY enabled
        debug_log('CoreXY enabled')
        //
        break;
      case 'P': // Parking motion enabled
        debug_log('Parking motion enabled')
        //
        break;
      case 'Z': // Homing force origin enabled
        debug_log('Homing force origin enabled')
        //
        break;
      case 'H': // Homing single axis enabled
        debug_log('Homing single axis enabled')
        //
        break;
      case 'T': // Two limit switches on axis enabled
        debug_log('Two limit switches on axis enabled')
        //
        break;
      case 'A': // Allow feed rate overrides in probe cycles
        debug_log('Allow feed rate overrides in probe cycles')
        //
        break;
      case '$': // Restore EEPROM $ settings disabled
        debug_log('Restore EEPROM $ settings disabled')
        //
        break;
      case '#': // Restore EEPROM parameter data disabled
        debug_log('Restore EEPROM parameter data disabled')
        //
        break;
      case 'I': // Build info write user string disabled
        debug_log('Build info write user string disabled')
        //
        break;
      case 'E': // Force sync upon EEPROM write disabled
        debug_log('Force sync upon EEPROM write disabled')
        //
        break;
      case 'W': // Force sync upon work coordinate offset change disabled
        debug_log('Force sync upon work coordinate offset change disabled')
        //
        break;
      case 'L': // Homing init lock sets Grbl into an alarm state upon power up
        debug_log('Homing init lock sets Grbl into an alarm state upon power up')
        //
        break;
    }
  }
  status.machine.firmware.features = features;
}

// Handle probe output and reporting: [PRB:0.000,0.000,0.000:0]
function handleProbe(data, report) {
  debug_log(data);
  const prbData = data.substr(5).split(/,|\]/);
  const success = data.split(':')[2].split(']')[0];
  status.machine.probe.x = prbData[0];
  status.machine.probe.y = prbData[1];
  if (rotaryAxis != 'a') {
    status.machine.probe[rotaryAxis] = 0;
  }
  status.machine.probe.z = prbData[2].split(':')[0];
  status.machine.probe.state = success;
  if (report) {
    if (success > 0) {
      serverEmitOutput({
        command: '[ PROBE ]',
        response: "Probe Completed.",
        type: 'success'
      });
    }
    else {
      serverEmitOutput({
        command: '[ PROBE ]',
        response: "Probe move ERROR - probe did not make contact within specified distance",
        type: 'error'
      });
    }
  }

  serverEmit('prbResult', status.machine.probe);
}

function handleGreeting(data, command) {
  debug_log(data)
  // Machine Identification
  if (status.comms.connectionStatus == 1) {
    if (data.startsWith("GrblHAL")) {
      status.machine.firmware.type = "grbl";
      status.machine.firmware.platform = "grblHAL";
      status.machine.firmware.version = data.substr(8, 4); // get version
      rxBufferSize = GRBLHAL_RX_BUFFER_SIZE;
    }
    else if (data.startsWith("[FIRMWARE:grblHAL]")) {
      status.machine.firmware.type = "grbl";
      status.machine.firmware.platform = "grblHAL";
      rxBufferSize = GRBLHAL_RX_BUFFER_SIZE;
      // Parse version from separate [VER:...] line not here for this response
    }
    else if (data.includes("FluidNC")) { // Grbl 3.6 [FluidNC v3.6.5 (wifi) '$' for help]
      status.machine.firmware.type = "grbl";
      status.machine.firmware.platform = "FluidNC";
      status.machine.firmware.version = data.substr(19, 5); // get version
      rxBufferSize = GRBL_RX_BUFFER_SIZE;
    }
    else {
      status.machine.firmware.type = "grbl";
      status.machine.firmware.platform = "gnea";
      status.machine.firmware.version = data.substr(5, 4); // get version
      rxBufferSize = GRBL_RX_BUFFER_SIZE;
    }
    if (parseFloat(status.machine.firmware.version) < 1.1) { // If version is too old
      if (status.machine.firmware.version.length < 3) {
        debug_log('invalid version string, stay connected')
      }
      else {
        if (status.comms.connectionStatus > 0) {
          debug_log('WARN: Closing Port ' + port.path + " /  v" + parseFloat(status.machine.firmware.version));
        }
        else {
          debug_log('ERROR: Machine connection not open!');
        }
        serverEmitOutput({
          command: command,
          response: "Detected an unsupported version: Grbl " + status.machine.firmware.version + ". This is sadly outdated. Please upgrade to Grbl 1.1 or newer to use this software.  Go to http://github.com/gnea/grbl",
          type: 'error'
        });
      }
    }

    onGrblDetected();
  }
  // end of machine identification

  // handle Grbl reset
  status.comms.blocked = false;
  status.comms.paused = false;
  clearGcodeQueue(false);

  // after reset, immediately ask for modals
  gcodeQueue.splice(queuePointer, 0, "$G");
  if (status.machine.firmware.platform == "FluidNC") {
    // for FluidNC, set the report interval to 200ms
    gcodeQueue.splice(queuePointer, 0, "$RI=200");
  }
  send1Q();
}

function handleOK(data, command) {
  if (analogJogState == 1) {
    sendAnalogJogCommand();
    return;
  }
  else if (analogJogState == 2) {
    addQRealtime(String.fromCharCode(0x85)); // canceljog
    if (analogJogOkTimeout) {
      clearTimeout(analogJogOkTimeout);
      analogJogOkTimeout = undefined;
    }
    analogJogState = 3;
    setTimeout(function() {
      analogJogState = 0;
      send1Q(); // restart queue
    }, 200);
    return;
  }

  if (mpgJogState == 1) {
    mpgJogState = 2;
    return;
  }

  serverEmit('ok', command);
  sentBuffer.shift();
  status.comms.queue = gcodeQueue.length - queuePointer + sentBuffer.length;
  if (command == "$CD") {
    serverEmitApp('fluidncConfig', fluidncConfig);
  }
  status.comms.blocked = false;
  if (jobStatusInternal > 0) {
    jobStatusData.queueIndex = queuePointer - sentBuffer.length;
    jobStatusData.sourceIndex = gcodeQueueLines[jobStatusData.queueIndex];
    emitJobStatus();
  }
  if (queuePointer < gcodeQueue.length) {
    send1Q();
  }
  else if (sentBuffer.length == 0) {
    clearGcodeQueue(true);
    if (jobStatusInternal == 1 || jobStatusInternal == 2) {
      jobStatusInternal += 2; // last command was accepted, just wait for idle
    }
  }
}

function emitJobStatus() {
  jobStatusData.currentTime = Date.now();
  serverEmitApp('jobStatus', jobStatusData);
}

function handleAlarm(data, command) {
  debug_log("ALARM:  " + data)

  const alarmCode = parseInt(data.split(':')[1]);
  const alarmMessage = alarmCode + ' - ' + grblStrings.alarms(alarmCode, status.machine.firmware.platform == "FluidNC");

  // certain alarm codes are safe and will not reset the home state
  const safeAlarmCodes = [0, 2, 4, 5, 12];
  if (!safeAlarmCodes.includes(alarmCode)) {
    status.machine.modals.homedRecently = false;
  }

  const commandMsg = command == undefined ? "" : (" [ " + command + " ]");
  debug_log('ALARM: ' + alarmMessage);
  status.comms.alarm = alarmMessage;
  if (alarmCode != 5) {
    serverEmit('toastErrorAlarm', {code: alarmCode, message: 'ALARM: ' + alarmMessage + commandMsg});
  }
  else {
    serverEmitOutput({
      command: 'ALARM',
      response: 'ALARM: ' + alarmMessage + commandMsg,
      type: 'error'
    });
  }

  clearGcodeQueue(false);
  analogJogState = 0;
  mpgJogState = 0;
  status.comms.connectionStatus = 5;
}

function handleError(data, command) {
  const errorCode = parseInt(data.split(':')[1]);

  // there is a bug in grbl that sometimes a jog command enters a Run state instead of Jog, causing the
  // next jog command to fail. just cancel the jog and ignore the error
  if (errorCode == 8) {
    if (analogJogState != 0) {
      analogJogState = 0;
      return;
    }
    if (mpgJogState != 0) {
      mpgJogState = 0;
      return;
    }
  }

  let lastAlarm = "";
  if (errorCode == 9 && status.comms.connectionStatus == 5 && status.comms.alarm.length > 0) {
    lastAlarm = "<hr>This error may just be a symptom of an earlier event:<br> ALARM: " + status.comms.alarm
  }
  const commandMsg = command == undefined ? "" : (" [ " + command + " ]");
  const errorMsg = grblStrings.errors(errorCode, status.machine.firmware.platform == "FluidNC");
  debug_log('ERROR: ' + errorCode + ' - ' + errorMsg + commandMsg);
  serverEmit('toastError', {code: errorCode, message: 'ERROR: ' + errorCode + ' - ' + errorMsg + commandMsg + lastAlarm});

  clearGcodeQueue(false);
  analogJogState = 0;
  mpgJogState = 0;

  if (status.comms.connectionStatus != 5) {
    // an error doesn't stop immediately, and doesn't stop the spindle/coolant. queue M5 and M9 to stop them at the end of the move
    addQToEnd("M5");
    addQToEndAndKick("M9");
  }
  status.comms.connectionStatus = 5;
}

function onParserData(data) {
  let command = sentBuffer[0];
  const internalJog = analogJogState != 0 || mpgJogState != 0;
  if (data.startsWith("<")) {
    parseStatusReport(data);
    if (command == "?") {
      serverEmitOutput({
        command: command,
        response: data,
        type: 'info'
      });
    }
  }
  else if (data.startsWith("[VER:")) {
    parseVersion(data);
    serverEmit('status', status);
  }
  else if (data.startsWith("[OPT:")) {
    parseOptions(data);
    serverEmit('features', status.machine.firmware.features);
  }
  else if (data.startsWith("[GC:")) {
    parseModals(data);
  }
  else if (data.startsWith("[PRB:")) {
    handleProbe(data, command != "$#" && command != undefined);
  }
  else if (data.startsWith("Grbl") || data.startsWith("[FIRMWARE:grblHAL]")) { // Check if it's Grbl
    handleGreeting(data, command);
  }
  else if (data.startsWith("ok")) {
    handleOK(data, command); // Got an OK so we are clear to send
  }
  else if (data.startsWith('ALARM') && status.comms.connectionStatus >= 2) {
    handleAlarm(data, command);
  }
  else if (data.startsWith('error') && status.comms.connectionStatus >= 2) {
    handleError(data, command); // Error received -> stay blocked stops queue
  }
  else if (data.startsWith("$13=")) {
    const newScaleXYZ = parseInt(data.substr(4)) == 1 ? 25.4 : 1;
    if (statusScaleXYZ != newScaleXYZ) {
      const ds = newScaleXYZ / statusScaleXYZ;
      status.machine.position.offset.x = parseFloat((status.machine.position.offset.x * ds).toFixed(config.posDecimals));
      status.machine.position.offset.y = parseFloat((status.machine.position.offset.y * ds).toFixed(config.posDecimals));
      status.machine.position.offset.z = parseFloat((status.machine.position.offset.z * ds).toFixed(config.posDecimals));
      status.machine.position.work.x = parseFloat((status.machine.position.work.x * ds).toFixed(config.posDecimals));
      status.machine.position.work.y = parseFloat((status.machine.position.work.y * ds).toFixed(config.posDecimals));
      status.machine.position.work.z = parseFloat((status.machine.position.work.z * ds).toFixed(config.posDecimals));
      if (rotaryAxis != 'a') {
        status.machine.position.offset.a = parseFloat((status.machine.position.offset.a * ds).toFixed(config.posDecimals));
        status.machine.position.work.a = parseFloat((status.machine.position.work.a * ds).toFixed(config.posDecimals));
      }
      status.machine.overrides.realFeed *= ds;
      statusScaleXYZ = newScaleXYZ;
    }

    const newScaleA = (persistentConfig.grblInchScaleA && status.machine.firmware.platform == "gnea") ? newScaleXYZ : 1;
    if (statusScaleA != newScaleA) {
      if (rotaryAxis == 'a') {
        const ds = newScaleA / statusScaleA;
        status.machine.position.offset.a = parseFloat((status.machine.position.offset.a * ds).toFixed(config.posDecimals));
        status.machine.position.work.a = parseFloat((status.machine.position.work.a * ds).toFixed(config.posDecimals));
        status.machine.overrides.realFeed *= ds;
      }
      statusScaleA = newScaleA;
    }
  }
  else if (data.startsWith("$32=")) {
    // detect laser mode to know if the spindle delay should be used
    status.misc.laserMode = (parseInt(data.substr(4)) == 1);
  }
  else if (data.startsWith("[MSG:Reset to continue]")) {
    clearGcodeQueue(false);
    debug_log("[MSG:Reset to continue] -> Sending Reset")
    addQRealtime(String.fromCharCode(0x18)); // ctrl-x
  }
  else if (data.includes('WARNING: After HALT you should HOME as position is currently unknown') && status.comms.connectionStatus >= 2) {
    clearGcodeQueue(false);
    status.comms.connectionStatus = 2;
  }
  else if (data.includes('Emergency Stop Requested') && status.comms.connectionStatus >= 2) {
    debug_log("Emergency Stop Requested")
    clearGcodeQueue(false);
    status.comms.connectionStatus = 5;
  }
  else if (command == "$CD" && data != "ok") {
    fluidncConfig += data + "\n";
  }

  if (command) {
    command = command.replace(/(\r\n|\n|\r)/gm, "");

    if (command != "?" && data.length > 0 && !data.includes('<')) {
      serverEmitOutput({
        command: command,
        response: data,
        type: 'info'
      });
    }
  }
  else {
    if (!data.startsWith("<") && !internalJog) {
      serverEmitOutput({
        command: "",
        response: data,
        type: 'info'
      });
    }
  }
}

function onGrblDetected() {
  if (connectionCancelToken) {
    connectionCancelToken.abort = true;
  }
  debug_log("GRBL detected");
  setTimeout(function() {
    serverEmitApp('grbl', status.machine.firmware);
  }, 100)
  // Start interval for status queries
  clearInterval(grblStatusLoop);
  grblStatusLoop = undefined;
  if (status.machine.firmware.platform != "FluidNC") { // FluidNC uses a different method to get status
    grblStatusLoop = setInterval(function() {
      if (status.comms.connectionStatus > 0) {
        addQRealtime("?");
      }
    }, 200);
  }
  status.comms.connectionStatus = 2;
  status.machine.modals.homedRecently = false;

  serverEmitOutput({
    command: 'connect',
    response: "Firmware Detected:  " + status.machine.firmware.platform + " version " + status.machine.firmware.version + " on " + status.comms.interfaces.activePort,
    type: 'success'
  });
}

// Helper promise that creates a cancelable delay
function connectionDelay(ms, cancelToken) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      (cancelToken.abort ? reject : resolve)();
    }, ms);
  });
}

// Initiates handshake with the controller
async function connectController(data) {
  // set status
  status.comms.connectionStatus = 1;
  if (data.type == "usb") {
    status.comms.interfaces.activePort = port.path;
    status.comms.interfaces.type = data.type;
    status.comms.interfaces.activeBaud = port.baudRate;
  }
  else if (data.type == "telnet") {
    status.comms.interfaces.activePort = data.ip;
    status.comms.interfaces.type = data.type;
    status.comms.interfaces.activeBaud = "net";
  }

  debug_log("PORT INFO: Connected to " + port.path + " at " + port.baudRate);
  serverEmitOutput({
    command: 'connect',
    response: "PORT INFO: Port is now open: " + port.path + " - Attempting to detect Controller...",
    type: 'info'
  });

  serverEmitOutput({
    command: 'connect',
    response: "Attempting to detect Controller: (Ctrl+X)",
    type: 'info'
  });

  if (connectionCancelToken) {
    connectionCancelToken.abort = true; // cancel any previous connection
  }

  try {
    connectionCancelToken = {abort: false};

    // First attempt - send Ctrl+X and wait for response
    addQRealtime(String.fromCharCode(0x18));
    debug_log("Sent: Ctrl+X");

    await connectionDelay(persistentConfig.grblWaitResponse * 1000, connectionCancelToken);

    if (data.type == "usb") {
      // Second attempt - toggle DTR to trigger a reset
      debug_log("Didn't detect firmware after Ctrl+X. Lets try enabling DTR");
      serverEmitOutput({
        command: 'connect',
        response: "Attempting to reset Controller: (DTR Enable)",
        type: 'info'
      });
      port.set({dtr: true});

      // Wait for the bootloader to give up on connecting with the programmer and start the main code. Ideally this should send a greeting automatically
      await connectionDelay(persistentConfig.grblWaitReboot * 1000, connectionCancelToken);

      // If no greeting was received, send one more Ctrl+X and wait for response
      addQRealtime(String.fromCharCode(0x18));
      debug_log("Sent: Ctrl+X");

      await connectionDelay(persistentConfig.grblWaitResponse * 1000, connectionCancelToken);
    }

    // Finally give up and close the port
    debug_log("No supported firmware detected. Closing port " + port.path);
    serverEmitOutput({
      command: 'connect',
      response: `ERROR!:  No Response from Controller - See https://github.com/OpenBuilds/docs-migrated/wiki for troubleshooting information. Closing port ` + port.path,
      type: 'error'
    });
    closePort();
  }
  // eslint-disable-next-line no-unused-vars, no-empty
  catch (ex) {}
}

function machineSendRealtime(gcode) {
  debug_log("SENDING: " + gcode)
  if (port.isOpen) {
    // realtime commands doesn't count toward the queue, does not generate OK
    port.write(gcode);
  }
  else {
    debug_log("PORT NOT OPEN")
  }
}

function machineSend(gcode) {
  debug_log("SENDING: " + gcode)
  if (port.isOpen) {
    if (gcode.match(/T([\d.]+)/i)) {
      const tool = parseFloat(RegExp.$1);
      status.machine.tool.nexttool.number = tool
      status.machine.tool.nexttool.line = gcode
    }
    port.write(gcode);
    debug_log("SENT: " + gcode)
  }
  else {
    debug_log("PORT NOT OPEN")
  }
}

// Splits the data into lines and adds them to the queue
// Removes comments
function addLinesToQueue(data, isJob) {
  let empty = true;
  data = data.split(/\r?\n/);

  if (isJob) {
    // If starting a job while the queue is not empty, set all existing commands to line 0
    // Normally this should be prevented by locking the Run button, however a misguided script could potentially do this
    gcodeQueueLines.length = gcodeQueue.length;
    gcodeQueueLines.fill(0);
  }

  for (let i = 0; i < data.length; i++) {

    let line = data[i].replace("%", "").split(';')[0]; // Remove everything after ; = comment

    // remove () comments
    let commentStart = line.indexOf('(');
    while (commentStart >= 0) {
      const commentEnd = line.indexOf(')', commentStart);
      if (commentEnd < 0) {
        line = line.slice(0, commentStart);
        break;
      }
      line = line.slice(0, commentStart) + line.slice(commentEnd + 1);
      commentStart = line.indexOf('(');
    }

    const tosend = line.trim();
    if (tosend.length > 0) {
      if (tosend.length >= rxBufferSize) {
        serverEmit('toastError', {message: 'ERROR: Line ' + (i+1) + " exceeds the maximum limit of " + (rxBufferSize-1) + " characters.<br><br>[" + data[i] + "]"});
        gcodeQueueLines.length = 0;
        gcodeQueue.length = 0;
        return false;
      }
      const start = gcodeQueue.length;
      if (addQToEnd(tosend) && isJob && status.misc.spindleDelay > 0 && !status.misc.laserMode) {
        const Mindex = tosend.toUpperCase().indexOf("M");
        const Mval = Mindex >= 0 ? parseFloat(tosend.slice(Mindex + 1)) : 0;
        if (Mval == 3 || Mval == 4) {
          addQToEnd("G4 P" + parseInt(status.misc.spindleDelay) + ".");
        }
      }
      if (isJob) {
        gcodeQueueLines.length = gcodeQueue.length;
        gcodeQueueLines.fill(i, start);
      }
      else if (gcodeQueueLines.length > 0) {
        // if non-job commands are queued after a job, repeat the last line
        gcodeQueueLines.fill(i, gcodeQueueLines.at(-1));
      }
      empty = false;
    }
  }

  return !empty;
}

function runSimpleJob(object, callback) {
  if (typeof object == 'string') {
    runJob({gcode: object}, callback);
  }
  else {
    runJob({gcode: object.data, completedMsg: object.completedMsg}, callback);
  }
}

function runJobCrc(data, crcCallback) {
  if (data.crc != currentGcodeCrc) {
    console.error("JOB CRC DOESN'T MATCH", "REQUESTED", data.crc, "CURRENT", currentGcodeCrc);
    crcCallback(false);
  }
  else {
    const jobResult = runJob({gcode: currentGcode, gcodeName: data.gcodeName, isJob: true});
    crcCallback(true, jobResult);
  }
}

function runJob(object, callback) {
  if (status.comms.connectionStatus < 2 || pendingStop > 0) {
    if (callback) {
      callback(false);
    }
    return status.comms.connectionStatus < 2 ? "disconnected" : "pending stop";
  }

  if (object.isJob && jobStatusData && jobStatusData.isJob) {
    return "another job in progress"; // don't start another job while one is running
  }

  const gcode = object.gcode;

  if (gcode && addLinesToQueue(gcode, true)) {
    jobStatusInternal = 1;
    gcodeQueueLines.push(gcodeQueueLines.at(-1) + 1);
    const currentTime = Date.now();
    const queueIndex = queuePointer - sentBuffer.length;
    jobStatusData = {
      isJob: object.isJob == true,
      queueIndex: queueIndex,
      queueCount: gcodeQueue.length,
      sourceIndex: gcodeQueueLines[queueIndex],
      sourceCount: gcodeQueueLines.at(-1),
      startTime: currentTime,
      currentTime: currentTime,
    };

    emitJobStatus();
    if (queueCounterLoop == undefined) {
      queueCounterLoop = setInterval(emitJobStatus, 1000); // send status every second in case of a multi-second command
    }

    status.misc.jobStatus = 1;
    send1Q(); // send first line
    status.comms.connectionStatus = 3;

    if (callback) {
      pendingJobCallbacks.push({
        callback: callback,
        report: {
          startTime: currentTime,
        }
      });
    }

    if (object.isJob) {
      setCurrentGcode(gcode, object.gcodeName);
    }

    if (object.completedMsg) {
      jobCompletedMsg = object.completedMsg;
    }
    return true;
  }
  else if (callback) {
    callback(false);
  }
  return "invalid gcode";
}

function runCommand(data) {
  debug_log('Run Command (' + data.replace('\n', '|') + ')');
  if (status.comms.connectionStatus > 0 && data && pendingStop == 0) {
    if (addLinesToQueue(data, false)) {
      send1Q();
    }
  }
}

function calcBufferSpace() {
  let space = rxBufferSize;
  for (const line of sentBuffer) {
    space -= line.length + 1;
  }
  return space;
}

function send1Q() {
  if (analogJogState != 0 || mpgJogState != 0) return; // can't send during jogging
  if (status.comms.connectionStatus > 0) {
    while (queuePointer < gcodeQueue.length && !status.comms.blocked && !status.comms.paused) {
      const spaceLeft = calcBufferSpace();

      // Do we have enough space in the buffer?
      if (gcodeQueue[queuePointer].length < spaceLeft) {
        const gcode = gcodeQueue[queuePointer];
        if (jobStatusInternal == 1 && gcode.startsWith("$J")) {
          jobStatusInternal = 2;
          status.misc.jobStatus = 2;
        }
        if (gcode.startsWith("$H") && status.machine.firmware.platform == "gnea" && status.comms.runStatus == "Idle") {
          status.comms.runStatus = "Home"; // classic Grbl doesn't send updates during homing, so we never get to see a "Home" status
        }
        queuePointer++;
        sentBuffer.push(gcode);
        machineSend(gcode + '\n');
      }
      else {
        status.comms.blocked = true;
      }

      if (config.singleCommandMode) break; // set singleCommandMode to false to push as many commands as fit in the buffer
    }
  }
  else {
    debug_log('Not Connected')
  }
}

// Clears the queue and generates a queueComplete event
function clearGcodeQueue(success) {
  if (gcodeQueue.length > 0) {
    const data = {
      failed: !success,
    }
    serverEmit('queueComplete', data);
    if (jobStatusInternal > 0) {
      emitJobStatus();
    }
  }

  status.comms.queue = 0;
  gcodeQueue.length = 0; // Dump the Queue
  sentBuffer.length = 0;
  gcodeQueueLines.length = 0;
  queuePointer = 0;

  if (!success) {
    finalizeJob(false); // on failure, also finalize the job right now
    jogWindowProgress(0);
  }
  else if (jobStatusInternal == 0 && status.comms.connectionStatus > 2 && status.comms.connectionStatus < 5) {
    status.comms.connectionStatus = 2; // finished non-job queue
    jogWindowProgress(0);
  }
}

// If a job is currently in progress, sends the jobComplete message
function finalizeJob(success) {
  if (jobStatusInternal > 0) {
    emitJobStatus();
    for (let job of pendingJobCallbacks) {
      job.report.endTime = Date.now();
      job.report.success = success;
      job.report.alarm = status.comms.alarm;
      job.callback(success, job.report);
    }
    pendingJobCallbacks.length = 0;
    const data = {
      failed: !success,
      isJob: jobStatusData.isJob,
      jobCompletedMsg: jobCompletedMsg,
      jobStartTime: jobStatusData.startTime,
      jobEndTime: Date.now()
    }
    serverEmitApp('jobComplete', data);
    jobCompletedMsg = "";
    jobStatusInternal = 0;
    jobStatusData = undefined;
    status.misc.jobStatus = 0;
    if (status.comms.connectionStatus != 5) {
      status.comms.connectionStatus = 2;
    }
    clearInterval(queueCounterLoop);
    queueCounterLoop = undefined;
    jogWindowProgress(0);
  }
}

const modalCommands = [
  'G54', 'G55', 'G56', 'G57', 'G58', 'G59', 'G17', 'G18', 'G19',
  'G90', 'G91', 'G93', 'G94', 'G20', 'G21', 'G40', 'G43\\.1', 'G49',
  'M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M7', 'M8', 'M9', 'M30',
  'M00', 'M01', 'M02', 'M03', 'M04', 'M05', 'M07', 'M08', 'M09'];
const modalCommandsRegExp = new RegExp(modalCommands.join("|"));

// Returns true if a modal command was found
function addQToEnd(gcode) {
  const testGcode = gcode.toUpperCase();

  if (rotaryAxisUpper != 'A') {
    let Aindex = testGcode.indexOf('A');
    const Windex = testGcode.indexOf(rotaryAxisUpper);
    if (Windex >= 0) {
      const tail = gcode.slice(Windex + 1);
      const nextWord = tail.search(/[A-Z]/);
      gcode = gcode.slice(0, Windex);
      if (nextWord >= 0) {
        gcode += tail.slice(nextWord);
        if (Aindex > Windex) {
          Aindex -= nextWord + 1; // account for the removed characters
        }
      }
      if (testGcode.startsWith("$J=") && gcode.search(/[XYZA]/) < 0) {
        // Special case for jog command with no coordinates - which will move all axes to 0. In this case add the original line as a comment
        gcodeQueue.push("; " + testGcode);
        return false;
      }
    }
    if (Aindex >= 0) {
      gcode = gcode.slice(0, Aindex) + rotaryAxisUpper + gcode.slice(Aindex + 1);
    }
  }
  gcodeQueue.push(gcode);

  if (testGcode.includes("$H")) {
    status.machine.modals.homedRecently = true;
  }
  else if (testGcode == "$CD") {
    fluidncConfig = ""; // empty string
  }
  else if (!testGcode.startsWith("$J=") && modalCommandsRegExp.test(testGcode)) {
    gcodeQueue.push("$G");
    return true;
  }
  else if (testGcode.match(/T([\d.]+)/i)) {
    gcodeQueue.push("$G");
    return true;
  }
  return false;
}

// Adds a line to the queue and kicks the sender if currently idle
function addQToEndAndKick(gcode) {
  addQToEnd(gcode);
  if (sentBuffer.length == 0) {
    send1Q(); // nothing in the pending buffer, start the queue
  }
}

function addQRealtime(gcode) {
  // realtime command skip the queue as it doesn't respond with an ok
  // doesn't count towards the RX buffer limit
  machineSendRealtime(gcode);
}

function finalizeStop() {
  addQRealtime(String.fromCharCode(0x18)); // ctrl-x
  clearTimeout(pendingStopTimeout);
  pendingStopTimeout = undefined;
  pendingStop = 0;
  if (finalizeStopCallback) finalizeStopCallback();
  finalizeStopCallback = undefined;
}

// 'abort' - immediate reset
// 'stop' - hold first, then reset
// 'jog' - stops an ongoing jog
// 'smart' - depends on the current status: nothing if idle, 'jog' if jogging, or 'stop' otherwise
function stop(data, callback) {
  if (status.comms.connectionStatus == 0) {
    debug_log('ERROR: Machine connection not open!');
    if (callback) callback();
    return;
  }

  // convert from old style parameter to new
  if (data.abort) data = 'abort';
  if (data.stop) data = 'stop';
  if (data.jog) data = 'jog';

  if (data == 'smart') {
    if (status.comms.connectionStatus == 2 && sentBuffer.length == 0 && status.comms.runStatus == "Idle") {
      if (callback) callback();
      return;
    }
    data = status.comms.runStatus == "Jog" ? 'jog' : 'stop';
  }

  status.comms.paused = true;

  switch (data) {
    case 'abort':
      addQRealtime(String.fromCharCode(0x18)); // ctrl-x
      status.comms.alarm = "";
      break;

    case 'stop':
      finalizeStopCallback = finalizeStopCallback || callback;
      if (pendingStop > 0) return; // already stopping
      addQRealtime('!'); // hold
      status.comms.alarm = "";
      pendingStop = 1;
      pendingStopTimeout = setTimeout(finalizeStop, 1000); // use a generous timeout to ensure hold:0 is reached
      callback = undefined;
      break;

    case 'jog':
      addQRealtime(String.fromCharCode(0x85)); // cancel jog
      break;
  }

  if (status.machine.firmware.version === '1.1d') {
    addQRealtime(String.fromCharCode(0x9E)); // Stop Spindle/Laser
  }

  status.comms.blocked = false;
  status.comms.paused = false;
  clearGcodeQueue(false);
  if (callback) callback();
}

function stopAndClosePort() {
  if (status.comms.connectionStatus > 0) {
    stop('stop', closePort);
  }
}

function pause() {
  if (status.comms.connectionStatus == 3) {
    status.comms.paused = true;
    debug_log('PAUSE');
    addQRealtime('!'); // Send hold command
    debug_log('Sent: !');
    if (status.machine.firmware.version === '1.1d') {
      addQRealtime(String.fromCharCode(0x9E)); // Stop Spindle/Laser
      debug_log('Sent: Code(0x9E)');
    }
    status.comms.connectionStatus = 4;
  }
  else {
    debug_log('ERROR: Machine connection not open!');
  }
}

function unpause() {
  if (status.comms.connectionStatus > 0) {
    debug_log('UNPAUSE');
    addQRealtime('~'); // Send resume command
    debug_log('Sent: ~');
    status.comms.paused = false;
    status.comms.blocked = false;
    setTimeout(send1Q, 200); // restart queue
    status.comms.connectionStatus = 3;
  }
  else {
    debug_log('ERROR: Machine connection not open!');
  }
}

function sendAnalogJogCommand() {
  if (analogJogType == "xy") {
    let length = Math.sqrt(analogJogDir.dx*analogJogDir.dx + analogJogDir.dy*analogJogDir.dy);
    let speedXY = analogJogSettings.speedXY * length;
    let dt = 0.01 / 60; // 10ms per command
    if (status.machine.firmware.blockBufferSize > 50) {
      dt /= 2; // use 5ms for machines with larger planning buffer to improve cornering responsiveness
    }

    let dx = rotaryAxis == 'x' ? 0 : analogJogDir.dx;
    let dy = rotaryAxis == 'y' ? 0 : analogJogDir.dy;
    if (Math.abs(dx) < analogJogDeadzone.x) {
      dx = 0;
    }
    else if (analogJogDeadzone.x > 0) {
      analogJogDeadzone.x = 0;
      if (Math.abs(dy) < analogJogDeadzone.y) {
        analogJogDeadzone.y = persistentConfig.xyDeadzone2 / 100;
      }
    }
    if (Math.abs(dy) < analogJogDeadzone.y) {
      dy = 0;
    }
    else if (analogJogDeadzone.y > 0) {
      analogJogDeadzone.y = 0;
      if (Math.abs(dx) < analogJogDeadzone.x) {
        analogJogDeadzone.x = persistentConfig.xyDeadzone2 / 100;
      }
    }
    const dx0 = speedXY * dx * dt;
    const dy0 = speedXY * dy * dt;

    if (analogJogSettings.enableLimits) {
      let dx1 = analogJogPosition.x;
      let dy1 = analogJogPosition.y;
      if (dx0 < 0) {
        analogJogPosition.x = Math.max(analogJogPosition.x + dx0, Math.min(analogJogPosition.x, analogJogSettings.minX));
      }
      else if (dx0 > 0) {
        analogJogPosition.x = Math.min(analogJogPosition.x + dx0, Math.max(analogJogPosition.x, analogJogSettings.maxX));
      }
      if (dy0 < 0) {
        analogJogPosition.y = Math.max(analogJogPosition.y + dy0, Math.min(analogJogPosition.y, analogJogSettings.minY));
      }
      else if (dy0 > 0) {
        analogJogPosition.y = Math.min(analogJogPosition.y + dy0, Math.max(analogJogPosition.y, analogJogSettings.maxY));
      }
      dx1 = analogJogPosition.x - dx1;
      dy1 = analogJogPosition.y - dy1;

      const distance0 = Math.sqrt(dx0*dx0 + dy0*dy0);
      const distance1 = Math.sqrt(dx1*dx1 + dy1*dy1);
      if (distance1 < distance0) {
        speedXY *= Math.max(distance1 / distance0, 0.1); // reduce speed if one of the axes gets clamped by the edge
      }
    }
    else {
      analogJogPosition.x += dx0;
      analogJogPosition.y += dy0;
    }
    speedXY = Math.max(speedXY, 10);

    let gcode = "$J=G53 G90 G21 ";
    if (rotaryAxis != 'x') {
      gcode += "X" + analogJogPosition.x.toFixed(3);
    }
    if (rotaryAxis != 'y') {
      gcode += " Y" + analogJogPosition.y.toFixed(3);
    }
    gcode += " F" + speedXY.toFixed(3) + "\n";
    machineSendRealtime(gcode);
  }
  if (analogJogType == "z") {
    let length = Math.abs(analogJogDir.dz);
    let speedZ = analogJogSettings.speedZ * length;
    const dt = 0.01 / 60; // 10ms per command

    const dz0 = speedZ * analogJogDir.dz * dt;
    if (analogJogSettings.enableLimits) {
      if (dz0 < 0) {
        analogJogPosition.z = Math.max(analogJogPosition.z + dz0, Math.min(analogJogPosition.z, analogJogSettings.minZ));
      }
      else {
        analogJogPosition.z = Math.min(analogJogPosition.z + dz0, Math.max(analogJogPosition.z, analogJogSettings.maxZ));
      }
    }
    else {
      analogJogPosition.z += dz0;
    }

    const gcode = "$J=G53 G90 G21 Z" + analogJogPosition.z.toFixed(3) + " F" + speedZ.toFixed(3) + "\n";
    machineSendRealtime(gcode);
  }
}

/*
data.dx, data.dy, data.dz - analog move between -1 and 1. moving on all 3 axes should work, however the joystick only does XY and Z separately
data.setting = {
  minX: 0, // in mm
  maxX: 400,
  minY: 0,
  maxY: 400,
  minZ: 0,
  maxZ: -100,
  enableLimits: true, // ignores min and max if false
  speedXY: 4000, // in mm/min
  speedZ: 100, // in mm/min
};
*/

function onAnalogJog(data) {
  if (data.stop) {
    if (analogJogState == 1) {
      analogJogType = "";
      analogJogState = 2;
      analogJogOkTimeout = setTimeout(function() {
        addQRealtime(String.fromCharCode(0x85)); // canceljog
        analogJogState = 0;
      }, 100);
      analogJogDir = undefined;
    }
  }
  else {
    if (data.settings) {
      analogJogSettings = data.settings;
    }
    analogJogDir = {dx: data.dx, dy: data.dy, dz: data.dz};
    if (rotaryAxis != 'a') {
      analogJogDir['d' + rotaryAxis] = 0;
    }
    if (analogJogState == 0) {
      if (status.comms.runStatus == "Idle" && gcodeQueue.length == 0 && sentBuffer.length == 0 && status.comms.connectionStatus == 2) {
        if (data.dx != 0 || data.dy != 0) {
          analogJogType = "xy";
          analogJogDeadzone = {x: persistentConfig.xyDeadzone1 / 100, y: persistentConfig.xyDeadzone1 / 100};
        }
        else if (data.dz != 0) {
          analogJogType = "z";
        }
        if (analogJogType) {
          analogJogState = 1;
          analogJogPosition = {
            x: status.machine.position.work.x + status.machine.position.offset.x,
            y: status.machine.position.work.y + status.machine.position.offset.y,
            z: status.machine.position.work.z + status.machine.position.offset.z,
          }
          sendAnalogJogCommand();
        }
      }
    }
  }
}

function scaleMpgValue(x) {
  if (mpgJogSettings.work) {
    x -= status.machine.position.offset[mpgJogSettings.axis];
  }
  x /= mpgJogSettings.resolution;
  return x;
}

function unscaleMpgValue(x) {
  x *= mpgJogSettings.resolution;
  if (mpgJogSettings.work) {
    x += status.machine.position.offset[mpgJogSettings.axis];
  }
  return x;
}

function sendMpgJogCommand() {
  let stepCount = 0;
  let targetValue = mpgJogValue;
  const stepTime = Math.abs(mpgJogSettings.step * 60) / mpgJogSettings.speed; // seconds per step

  let curValue = status.machine.position.work[mpgJogSettings.axis] + status.machine.position.offset[mpgJogSettings.axis];

  let timeLeft = (mpgJogSettings.timeout - Date.now()) / 1000;
  timeLeft -= (Math.abs(curValue - mpgJogValue) * 60) / mpgJogSettings.speed;

  while (timeLeft > 0 && mpgJogSettings.count > 0) {
    mpgJogSettings.count--;
    let nextValue = targetValue + mpgJogSettings.step;
    let valid = true;
    if (mpgJogSettings.enableLimits) {
      if (mpgJogSettings.step < 0) {
        if (nextValue < mpgJogSettings.min) {
          if (Math.round(scaleMpgValue(nextValue)) == Math.round(scaleMpgValue(mpgJogSettings.min))) {
            nextValue = mpgJogSettings.min;
          }
          else {
            valid = false;
          }
        }
      }
      else {
        if (nextValue > mpgJogSettings.max) {
          if (Math.round(scaleMpgValue(nextValue)) == Math.round(scaleMpgValue(mpgJogSettings.max))) {
            nextValue = mpgJogSettings.max;
          }
          else {
            valid = false;
          }
        }
      }
    }

    if (valid) {
      stepCount++;
      targetValue = nextValue;
      timeLeft -= stepTime;
    }
    else {
      mpgJogSettings.count = 0; // reached the machine limit, clear the count
      break;
    }
  }

  if (stepCount > 0) {
    const gcode = "$J=G53 G90 G21 " + mpgJogSettings.axis.toUpperCase() + targetValue.toFixed(3) + " F" + mpgJogSettings.speed.toFixed(0) + "\n";
    machineSendRealtime(gcode);
    mpgJogValue = targetValue;
    if (mpgJogState == 0) {
      mpgJogState = 1;
    }
  }
}

/*
data = {
  axis: 'X', // Y, Z, A
  min: -400, // always in mm
  max: 0, // always in mm
  enableLimits: true, // ignores min and max if false
  work: true, // true for work space, false for MCS
  resolution: 0.0254, // the value of the least significant digit in the display - 0.0254 for 0.001 inches, 0.01 for 0.01mm
  step: step, // step size in mm (can be negative)
  count: count, // number of steps
  speed: 1000, // feed rate in mm/min
  timeout: 500, // stop after this many milliseconds after the last command (smaller for more responsive stop, but steps may be missed)
};
*/

function onMpgJog(data) {
  if (mpgJogState != 0) {
    if (mpgJogSettings.axis == data.axis && mpgJogSettings.step == data.step && mpgJogSettings.work == data.work) {
      // same axis, units and step size: add to the count
      data.count += mpgJogSettings.count;
    }
    else {
      return; // otherwise ignore
    }
    mpgJogSettings = data;
  }
  else {
    if (status.comms.runStatus != "Idle") {
      return; // need to be idle to start
    }

    mpgJogSettings = data;
    mpgJogValue = status.machine.position.work[data.axis] + status.machine.position.offset[data.axis];
    mpgJogValue = unscaleMpgValue(Math.round(scaleMpgValue(mpgJogValue)));
  }

  mpgJogSettings.timeout += Date.now();
  sendMpgJogCommand();
}

var jogWatchdogLoop = undefined;
var jogWatchdogTimer = undefined;

function jogWatchdog() {
  const time = Date.now();
  if (time > jogWatchdogTimer + 600) {
    addQRealtime(String.fromCharCode(0x85)); // canceljog
    clearInterval(jogWatchdogLoop);
    jogWatchdogLoop = undefined;
  }
}

function onJogWatchdog(data) {
  if (data.enable === false) {
    if (jogWatchdogLoop) {
      clearInterval(jogWatchdogLoop);
      jogWatchdogLoop = undefined;
    }
    return;
  }

  if (data.enable === true) {
    if (!jogWatchdogLoop) {
      jogWatchdogLoop = setInterval(jogWatchdog, 200);
    }
  }

  jogWatchdogTimer = Date.now();
}

function clearAlarm(data) {
  if (status.comms.connectionStatus > 0) {
    data = parseInt(data);
    debug_log('Clearing Queue: Method ' + data);
    switch (data) {
      case 1:
        debug_log('Clearing Lockout');
        addQRealtime('$X\n');
        sentBuffer.push("$X"); // hack: $X is not an immediate command and will generate "ok" response. add to sentBuffer to avoid desync of the queue
        status.comms.queue = gcodeQueue.length - queuePointer + sentBuffer.length;
        debug_log('Resuming Queue Lockout');
        serverEmitOutput({
          command: 'clear alarm',
          response: "Operator clicked Clear Alarm: Cleared Lockout",
          type: 'info'
        });
        break;
      case 2:
        debug_log('Emptying Queue');
        status.comms.queue = 0;
        queuePointer = 0;
        gcodeQueue.length = 0; // Dump the queue
        gcodeQueueLines.length = 0;
        sentBuffer.length = 0; // Dump bufferSizes
        debug_log('Clearing Lockout');

        clearInterval(queueCounterLoop);
        queueCounterLoop = undefined;
        jogWindowProgress(0);
        addQRealtime(String.fromCharCode(0x18)); // ctrl-x
        setTimeout(function() {
          debug_log('Sent: $X');
          addQToEndAndKick("$X");
        }, 500);
        status.comms.blocked = false;
        status.comms.paused = false;

        serverEmitOutput({
          command: '[clear alarm]',
          response: "Operator clicked Clear Alarm: Cleared Lockout and Emptied Queue",
          type: 'info'
        });
        break;
    }

    status.comms.alarm = "";
  }
  else {
    debug_log('ERROR: Machine connection not open!');
  }
  serverEmit('errorsCleared', true);
}

function onJobProgress(progress) {
  if (jobStatusInternal > 0) {
    jogWindowProgress(progress);
  }
}

function onConnection(socket) {
  socket.on('runJob', runSimpleJob);
  socket.on('runJobCrc', runJobCrc);
  socket.on('runCommand', runCommand);
  socket.on('jobProgress', onJobProgress);

   // Inject a live command into Serial stream in real-time (dev tool) even while a job is running, etc (straight Port.write from machineSendRealtime)
  socket.on('serialInject', machineSendRealtime);

  socket.on('pause', pause);
  socket.on('resume', unpause);
  socket.on('stop', stop);

  socket.on('closePort', stopAndClosePort);

  socket.on('clearAlarm', clearAlarm);

  socket.on('resetMachine', function() {
    if (status.comms.connectionStatus > 0) {
      debug_log('Reset Machine');
      addQRealtime(String.fromCharCode(0x18)); // ctrl-x
      debug_log('Sent: Code(0x18)');
    }
    else {
      debug_log('ERROR: Machine connection not open!');
    }
  });

  socket.on('spindleDelay', function(data) {
    status.misc.spindleDelay = data;
    if (persistentConfig.spindleDelay != data) {
      persistentConfig.spindleDelay = data;
      savePersistentConfig();
    }
  });

  socket.on('rotaryAxis', function(data) {
    rotaryAxis = data;
    rotaryAxisUpper = rotaryAxis.toUpperCase();
    status.misc.rotaryAxis = rotaryAxis;
  });

  socket.on('captureWcsHistory', function(data) {
    serverEmitApp('captureWcsHistory', data);
  });

  socket.on('analogJog', onAnalogJog);
  socket.on('mpgJog', onMpgJog);
  socket.on('jogWatchdog', onJogWatchdog);
}

function onDocReady(result) {
  result.firmware = status.machine.firmware;
  result.gcode = currentGcode;
  result.gcodeCrc = currentGcodeCrc;
  result.gcodeName = currentGcodeName;
}

function onPortOpen(_port, data) {
  port = _port;

  // setup listeners first
  const parser = port.pipe(new ReadlineParser({
    delimiter: '\r\n' // grbl always uses \r\n
  }));
  parser.on('data', onParserData);

  // then try to connect
  connectController(data);
}

function onPortClose() {
  clearInterval(queueCounterLoop);
  queueCounterLoop = undefined;
  clearInterval(grblStatusLoop);
  grblStatusLoop = undefined;
  jogWindowProgress(0);

  status.comms.interfaces.activePort = false;
  status.comms.interfaces.activeBaud = false;
  status.comms.connectionStatus = 0;
  status.comms.runStatus = "Pending";
  status.comms.queue = 0;
  status.comms.blocked = false;
  status.comms.paused = false;
  status.machine.firmware.type = "";
  status.machine.firmware.platform = "";
  status.machine.firmware.version = ""; // get version
  status.machine.firmware.date = "";
  status.machine.firmware.buffer = "";
  status.machine.firmware.features = [];
  status.machine.firmware.blockBufferSize = 0;
  status.machine.firmware.rxBufferSize = 0;
  rxBufferSize = GRBL_RX_BUFFER_SIZE;
  status.machine.inputs = [];
  status.machine.modals.homedRecently = false;
  gcodeQueue.length = 0;
  gcodeQueueLines.length = 0;
  sentBuffer.length = 0; // dump bufferSizes
  queuePointer = 0;
  jobStatusInternal = 0;
  jobStatusData = undefined;
  status.machine.position.offset.x = 0;
  status.machine.position.offset.y = 0;
  status.machine.position.offset.z = 0;
  status.machine.position.offset.a = 0;
  status.machine.position.work.x = 0;
  status.machine.position.work.y = 0;
  status.machine.position.work.z = 0;
  status.machine.position.work.a = 0;
}

function runJobRequest(req, res) {
  let upload = multer({
    storage: memoryStorage
  }).single('file');

  upload(req, res, function(err) {
    let result = {started: false};
    if (err) {
      result.err = err.toString();
    }
    else {
      const jobResult = runJob({gcode: req.file.buffer.toString(), gcodeName: req.body.gcodeName, isJob: true});
      if (jobResult === true) {
        result.started = true;
        result.crc = currentGcodeCrc;
        result.gcodeName = currentGcodeName;
      }
      else {
        result.err = jobResult;
      }
    }
    res.send(result);
  });
}

function setCurrentGcode(gcode, name) {
  if (currentGcode != gcode) {
    currentGcode = gcode;
    currentGcodeCrc = '#' + zlib.crc32(Buffer.from(gcode)).toString(16).padStart(8, '0');
  }
  currentGcodeName = name;
  return {
    gcode: currentGcode,
    gcodeCrc: currentGcodeCrc,
    gcodeName: currentGcodeName,
  };
}

function statusTick() {
  serverEmit('status', status);
  status.machine.position.display.x = status.machine.position.work.x;
  status.machine.position.display.y = status.machine.position.work.y;
  status.machine.position.display.z = status.machine.position.work.z;
  status.machine.position.display.a = status.machine.position.work.a;
}

function initGrblSender() {
  app.post('/runjob', runJobRequest);

  serverEvents.on('connect', onConnection);
  serverEvents.on('docReady', onDocReady);
  portEvents.on('open', onPortOpen);
  portEvents.on('close', onPortClose);

  // Global Update loop
  setInterval(statusTick, 100);
}

export {
  addQToEnd,
  addQToEndAndKick,
  addQRealtime,
  setCurrentGcode,
  stopAndClosePort,
  initGrblSender
};
