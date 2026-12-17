// core.js contains low-level core functionality and configurations, as well as the global "status"
// It has no app dependencies

// System dependencies
import packageJson from '../package.json' with { type: 'json' }; // get the version
import fs from 'fs';
import path from 'path';
import ip from 'ip';
import os from 'os';
import {
  app as electronApp,
} from 'electron';

import { fileURLToPath } from 'url';

// Global variables
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');

// Config
const config = {};
config.webPorts = process.env.GROOVE_WEB_PORT ? [parseInt(process.env.GROOVE_WEB_PORT)] : [3020, 3000, 3200, 3220];
config.webPortIdx = 0;
config.nextWebPort = function() {
  if (config.webPortIdx == config.webPorts.length) {
    config.webPort = `No ports were available to start the http server.\n\nWe tried port ${config.webPorts.join(", ")}.\n\nYou can set a custom port with the GROOVE_WEB_PORT environment variable.`;
  } else {
    config.webPort = config.webPorts[config.webPortIdx];
    config.webPortIdx++;
  }
  return config.webPort;
}
config.webPort = config.nextWebPort();
config.posDecimals = process.env.DRO_DECIMALS || 3;
config.singleCommandMode = true; // set to false to send as many commands as will fit in the RX buffer
config.maxRecentFiles = 10;
config.emulator = process.argv.indexOf("-emulator") > 0;

// Persistent config
// Individual settings are stored and restores wholesale.
// If you add a new sub-field to the initial settings, it will be destroyed on load
const persistentConfig = {
  trayIcon: false,
  trayIconStyle: "light",
  autoStart: false,
  defaultPaths: {},
  recentFiles: [],
  persistDisplayMode: false,
  grblWaitResponse: 1, // timeout for a response from Ctrl+X
  grblWaitReboot: 2, // timeout for bootloader to reboot after DTR toggle. this may have to be a large number for FluidNC, which takes a long time to start up
  grblInchScaleA: true, // if $13=1 on Grbl, scale the A axis the same as XYZ
  spindleDelay: 0,
  enableUpdates: true,
  forceDevMode: false,
  // xyDeadzone1 and 2 increase the initial deadzone to start moving with the analog stick.
  // It makes it easier to jog along a single axis. Set xyDeadzone2 to a larger number (like 20%) to lock the initial axis even further.
  xyDeadzone1: 10, // minimum initial X or Y value to begin moving
  xyDeadzone2: 10, // once in motion on X or Y, the other axis is ignored until it exceeds this value
};

const configFilePath = path.join(electronApp.getPath('userData'), "config.json");

function findLocalIpAddress() {
  const virtKeywords = ['virtual', 'vbox', 'virtualbox', 'vmware', 'wsl', 'docker', 'vpn', 'vethernet'];
  const virtPrefixes = ['veth', 'br-', 'bridge', 'utun', 'vnet', 'lo'];

  const interfaces = os.networkInterfaces();
  for (const adapter in interfaces) {
    const name = adapter.toLowerCase();
    if (!virtKeywords.some((x) => name.includes(x)) && !virtPrefixes.some(x => name.startsWith(x))) {
      const adapters = interfaces[adapter];
      for (let i = 0; i < adapters.length; i++) {
        const adapter = adapters[i];
        if (adapter.family == "IPv4" && adapter.mac != "00:00:00:00:00:00" && !adapter.internal) {
          return adapter.address;
        }
      }
    }
  }

  return ip.address();
}

// Main status
const status = {
  driver: {
    version: packageJson.version,
    ipaddress: findLocalIpAddress(),
    platform: process.platform,
    operatingsystem: false,
    powersettings: {
      usbselectiveAC: null,
      usbselectiveDC: null
    },
  },
  machine: {
    name: '',
    has4thAxis: false,
    inputs: [],
    overrides: {
      feedOverride: 100,
      spindleOverride: 100,
      realFeed: 0,
      realSpindle: 0
    },
    //
    tool: {
      nexttool: {
        number: 0,
        line: ""
      }
    },
    modals: {
      //motionmode: "G0", // G0, G1, G2, G3, G38.2, G38.3, G38.4, G38.5, G80
      coordinatesys: "G54", // G54, G55, G56, G57, G58, G59
      plane: "G17", // G17, G18, G19
      distancemode: "G90", // G90, G91
      arcdistmode: "G91.1", // G91.1
      feedratemode: "G94", // G93, G94
      unitsmode: "G21", // G20, G21
      radiuscomp: "G40", // G40
      tlomode: "G49", // G43.1, G49
      // programmode: "M0", // M0, M1, M2, M30
      spindlestate: "M5", // M3, M4, M5
      coolantstate: "M9", // M7, M8, M9
      homedRecently: false
      // tool: "0",
    },
    probe: {
      x: 0.00,
      y: 0.00,
      z: 0.00,
      state: -1
    },
    position: {
      work: {
        x: 0,
        y: 0,
        z: 0,
        a: 0,
      },
      offset: {
        x: 0,
        y: 0,
        z: 0,
        a: 0,
      },
      display: {
        x: 0,
        y: 0,
        z: 0,
        a: 0,
      }
    },
    firmware: {
      type: "",
      platform: "",
      version: "",
      date: "",
      buffer: [],
      features: [],
      blockBufferSize: 0,
      rxBufferSize: 0,
    },
  },
  comms: {
    connectionStatus: 0, //0 = not connected, 1 = opening, 2 = connected, 3 = playing, 4 = paused, 5 = alarm
    runStatus: "Pending",
    queue: 0,
    blocked: false,
    paused: false,
    interfaces: {
      type: "",
      ports: "",
      networkDevices: [],
      activePort: "" // or activeIP in the case of wifi/telnet?
    },
    alarm: ""
  },
  misc: { // information to pass to the frontend
    jobStatus: 0, // 0 - no job, 1 - running, 2 - jog job running (can't be paused)
    jobIsJob: false, // true for a real job from the uploaded gcode, false for tool jobs like probing
    trayIcon: false,
    trayIconStyle: "light",
    autoStart: false,
    enableUpdates: true,
    lastFilePath: "",
    spindleDelay: 0,
    laserMode: false,
    widgetCount: 0, // number of widgets currently connected
  },
};

// debug_log implementation
// To see console.log output run with `DEBUGCONTROL=true electron .` or set environment variable for DEBUGCONTROL=true
// debug_log debug overhead
var DEBUG = false;
if (process.env.DEBUGCONTROL) {
  DEBUG = true;
  console.log("Console Debugging Enabled")
}
function debug_log() {
  if (DEBUG) {
    console.log.apply(this, arguments);
  }
} // end Debug Logger

debug_log("Starting Groove Control v" + status.driver.version)

process.on('uncaughtException', function(err) {
  if (DEBUG) {
    debug_log(err)
  } else {
    console.log(err);
  }
})

process.on('exit', () => debug_log('exit'))

function savePersistentConfig() {
  try {
    const text = JSON.stringify(persistentConfig, null, 2);
    fs.writeFileSync(configFilePath, text, 'utf8');
  } catch (err) {
    debug_log(err);
  }
}

function loadPersistentConfig() {
  let saveConfig = false;
  try {
    const text = fs.readFileSync(configFilePath, 'utf8');
    const stored = JSON.parse(text);
    for (let prop in persistentConfig) {
      if (!Object.hasOwn(stored, prop)) {
        saveConfig = true;
        break;
      }
    }
    for (let prop in stored) {
      if (prop in persistentConfig && typeof(stored[prop]) == typeof(persistentConfig[prop])) {
        persistentConfig[prop] = stored[prop];
      }
    }
  } catch (err) {
    console.log("CONFIG FILE ERROR", err.message, err.code);
    debug_log(err);
    saveConfig = (err.code == "ENOENT");
  }

  status.misc.trayIcon = persistentConfig.trayIcon;
  status.misc.trayIconStyle = persistentConfig.trayIconStyle;
  status.misc.autoStart = persistentConfig.autoStart;

  persistentConfig.grblWaitResponse = Math.max(persistentConfig.grblWaitResponse, 0.1);
  persistentConfig.grblWaitReboot = Math.max(persistentConfig.grblWaitReboot, 0.1);

  if (persistentConfig.spindleDelay != 3 && persistentConfig.spindleDelay != 5 && persistentConfig.spindleDelay != 8) {
    persistentConfig.spindleDelay = 0;
  }
  status.misc.spindleDelay = persistentConfig.spindleDelay;

  persistentConfig.xyDeadzone2 = Math.max(persistentConfig.xyDeadzone2, persistentConfig.xyDeadzone1);

  return saveConfig;
}

function initCore() {
  if (loadPersistentConfig()) {
    savePersistentConfig();
  }
}

export {
  rootDir,
  debug_log,
  config,
  persistentConfig,
  status,
  savePersistentConfig,
  initCore,
};
