// grblPort.js handles the connection port (USB, telnet) for the controller

// System dependencies
import {
  SerialPort
} from 'serialport';

import _ from 'lodash';
import net from 'net';
import Evilscan from 'evilscan';


// App dependencies
import {
  debug_log,
  config,
  status,
} from './core.js';

import {
  serverEmitOutput,
  addConnectionHandler,
} from './server.js';

import {
  openEmulator,
} from './grblEmulator.js';


// Global variables
var grblPort = null;
var oldIpList;
var portOpenHandlers = [];
var portCloseHandlers = [];
var findPortsActive = false;
var findPortsInterval = undefined;
var findPortsCallback = undefined;


function friendlyPortName(port) {
  if (port.manufacturer == `(Standard port types)`) {
    return 'Motherboard Serial Port';
  }

  const productId = port.productId.toUpperCase();
  const vendorId = port.vendorId.toUpperCase();
  if (productId == '6001' && vendorId == '0403') {
    // found FTDI FT232
    return 'FTDI USB to Serial';
  }
  if (productId == '6015' && vendorId == '0403') {
    // found FTDI FT230x
    return 'FTDI USD to Serial';
  }
  if (productId == '606D' && vendorId == '1D50') {
    // found TinyG G2
    return 'Tiny G2';
  }
  if (productId == '003D' && vendorId == '2341') {
    // found Arduino Due Prog Port
    return 'Arduino Due Prog';
  }
  if ((productId == '0043' && vendorId == '2341') || (productId == '0001' && vendorId == '2341') || (productId == '0043' && vendorId == '2A03')) {
    // found Arduino Uno
    return 'Arduino Uno';
  }
  if (productId == '0042' && vendorId == '2341') {
    // found Arduino Mega
    return 'Arduino Mega';
  }
  if (productId == '7523' && vendorId == '1A86') {
    // found CH340
    return 'WCH.cn CH340 USB to UART';
  }
  if (productId == 'EA60' && vendorId == '10C4') {
    // found CP2102
    return 'Silicon Labs USB to UART';
  }
  if (productId == '000A' && vendorId == '2E8A') {
    // found CP2102
    return 'Raspberry Pi Pico CDC UART';
  }
  if (productId == '4001' && vendorId == '303A') {
    // found CP2102
    return 'OpenBuilds BLOX (with grblHAL)';
  }
  if (productId == '1001' && vendorId == '303A') {
    // found CP2102
    return 'OpenBuilds BLOX (Alternate Firmware)';
  }
  if (productId == '2303' && vendorId == '067B') {
    // found CP2102
    return 'Prolific USB to Serial';
  }
  return "";
}

async function findPorts() {
  if (findPortsActive) return;
  findPortsActive = true;

  const ports = await SerialPort.list();
  status.comms.interfaces.ports = [];
  for (const port of ports) {
    if (port.productId || port.vendorId) {
      port.note = friendlyPortName(port);
      status.comms.interfaces.ports.push(port);
    }
  }
  if (config.emulator) {
    status.comms.interfaces.ports.push({
      path: "EMU",
      note: "Emulator",
    });
  }

  findPortsActive = false;
  if (findPortsCallback) {
    findPortsCallback();
    findPortsCallback = undefined;
  }
}

function onPortError(err) {
  if (err.message != "Port is not open") {
    debug_log("Error: ", err.message);
    serverEmitOutput({
      command: '',
      response: "PORT ERROR: " + err.message,
      type: 'error'
    });

    if (status.comms.connectionStatus > 0) {
      debug_log('WARN: Closing Port ' + grblPort.path);
      status.comms.connectionStatus = 0;
      closePort();
    } else {
      debug_log('ERROR: Machine connection not open!');
    }
  }
}

function onPortClose() {
  debug_log("PORT INFO: Port closed");
  serverEmitOutput({
    command: 'disconnect',
    response: "PORT INFO: Port closed",
    type: 'info'
  });
  closePort();
  grblPort = null;
}

function connectTo(data) { // If a user picks a port to connect to, open a Node SerialPort Instance to it

  if (status.comms.connectionStatus < 1) {

    if (data.type == "usb" && data.port == "EMU") {
      console.log("connect", "Connecting to emulator");
      grblPort = openEmulator();
    } else if (data.type == "usb") {
      console.log("connect", "Connecting to " + data.port + " via " + data.type);

      let allowRtsCts = false
      let allowHupcl = false
      if (process.platform == 'darwin') {
        allowRtsCts = true // Fix for autoreset getting stuck on MacOS with Silabs Chip
        allowHupcl = true // Fix for autoreset getting stuck on MacOS with Silabs Chip
      }

      grblPort = new SerialPort({
        path: data.port,
        baudRate: parseInt(data.baud),
        rtscts: allowRtsCts,
        hupcl: allowHupcl // Don't set DTR - useful for X32 Reset
      });
    } else if (data.type == "telnet") {
      console.log("connect", "Connecting to " + data.ip + " via " + data.type);
      grblPort = net.connect(23, data.ip);
      grblPort.isOpen = true;
    }

    grblPort.on('error', onPortError);

    grblPort.on('ready', function() {
      portOpenHandlers.forEach((x) => x(grblPort, data));
    });

    grblPort.on('open', function() {
      portOpenHandlers.forEach((x) => x(grblPort, data));
    });

    grblPort.on('close', onPortClose);
  }
}

function closePort() {
  if (status.comms.interfaces.type == "usb") {
    if (grblPort && grblPort.isOpen) {
      let timeout;
      const port = grblPort;
      function closePortInternal() {
        if (timeout != undefined) {
          port.close();
          clearTimeout(timeout);
          timeout = undefined;
          portCloseHandlers.forEach((x) => x());
        }
      }

      timeout = setTimeout(closePortInternal, 500);
      grblPort.drain(closePortInternal);
      return;
    }
  } else if (status.comms.interfaces.type == "telnet") {
    if (grblPort && grblPort.isOpen) {
      grblPort.destroy();
      grblPort.isOpen = false;
    }
  }
  portCloseHandlers.forEach((x) => x());
}

function addPortOpenHandler(handler) {
  portOpenHandlers.push(handler);
}

function addPortCloseHandler(handler) {
  portCloseHandlers.push(handler);
}

// LAN Scanner
function scanForTelnetDevices(range) {
  let networkDevices = []
  oldIpList = status.comms.interfaces.networkDevices;
  const telnetScanOptions = {
    target: range,
    port: '23',
    status: 'TROU', // Timeout, Refused, Open, Unreachable
    banner: true
  };

  serverEmitOutput({
    command: 'network',
    response: "Starting network scan for: " + telnetScanOptions.target,
    type: 'success'
  });

  new Evilscan(telnetScanOptions, (err, scan) => {

    if (err) {
      serverEmitOutput({
        command: 'network',
        response: "Network Scan error: " + err,
        type: 'success'
      });
      return;
    }

    scan.on('result', (data) => {
      // fired when item is matching options
      if (data.status == "open") {
        let type = false;
        if (data.banner.includes("GrblHAL")) {
          type = "grblHAL"
        } else if (data.banner.includes("Grbl")) {
          type = "grbl"
        }
        networkDevices.push({
          ip: data.ip,
          type: type,
          banner: data.banner
        })
      }

    });

    // eslint-disable-next-line no-unused-vars
    scan.on('error', (err) => {
      //throw new Error(data.toString());
    });

    scan.on('done', () => {
      // finished !
      networkDevices.sort((a, b) => {
        return a.ip.split('.')[3] - b.ip.split('.')[3];
      });
      status.comms.interfaces.networkDevices = networkDevices;
      if (!_.isEqual(status.comms.interfaces.networkDevices, oldIpList)) {
        const newTelnetPorts = _.differenceWith(status.comms.interfaces.networkDevices, oldIpList, _.isEqual)
        if (newTelnetPorts.length > 0) {
          debug_log("Detected new device: " + newTelnetPorts[0].ip);
        }
        const removedTelnetPorts = _.differenceWith(oldIpList, status.comms.interfaces.networkDevices, _.isEqual)
        if (removedTelnetPorts.length > 0) {
          debug_log("No longer detecting device: " + removedTelnetPorts[0].ip);
        }
      }
      oldIpList = status.comms.interfaces.networkDevices;
      if (status.comms.interfaces.networkDevices.length > 0) {
        serverEmitOutput({
          command: 'network',
          response: "Network Scan completed. Found " + status.comms.interfaces.networkDevices.length + " devices.  Network addresses added to the Port selection dropdown.",
          type: 'success'
        });
      } else {
        serverEmitOutput({
          command: 'network',
          response: "Network Scan completed. Found " + status.comms.interfaces.networkDevices.length + " devices",
          type: 'error'
        });
      }
    });

    scan.run();
  });
}

function onConnection(socket) {
  socket.on('scannetwork', scanForTelnetDevices);

  socket.on('connectTo', connectTo);
}

function stopFindPorts(callback) {
  if (findPortsInterval) {
    clearInterval(findPortsInterval);
    findPortsInterval = undefined;
  }
  if (callback) {
    if (findPortsActive) {
      findPortsCallback = callback;
    } else {
      callback();
    }
  }
}

function initGrblPort() {
  addConnectionHandler(onConnection);

  findPorts();
  findPortsInterval = setInterval(function() {
    if (status.comms.connectionStatus == 0) {
      findPorts();
    }
  }, 1000);
}

export {
  closePort,
  addPortOpenHandler,
  addPortCloseHandler,
  stopFindPorts,
  initGrblPort,
};
