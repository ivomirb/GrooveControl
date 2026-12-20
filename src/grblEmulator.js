// grblEmulator.js implements a barebones emulator for local testing
// Supports jogging and setting WCS

import { SerialPortMock } from 'serialport';

var port;
var oldPortWrite;
var rxBuffer = "";
var emulatorInterval;

var state = {
  mx: 0, // work X
  my: 0,
  mz: 0,
  ma: 0,
  x0: 0, // offset
  y0: 0,
  z0: 0,
  a0: 0,
  g91: 90,
  feed: 0,
  realFeed: 0,
  status: "Idle",
};

var moveTarget = {mx: 0, my: 0, mz: 0, ma: 0};

var moveQueue = [
  // {mx, my, mz, ma, time (ms), feed}
];

const immediateCommands = {
  0x18: executeReset, // ctrl-x
  0x21: null, // ! hold
  0x3F: printStatus, // ? status
  0x7E: null, // ~ resume

  0x84: null, // door opened
  0x85: cancelJog, // cancel jog

  // feed
  0x91: null,
  0x92: null,
  0x93: null,
  0x94: null,
  0x95: null,

  // speed
  0x99: null,
  0x9A: null,
  0x9B: null,
  0x9C: null,
  0x9D: null,

  0x9E: null, // stop spindle
};

const specialCommands = {
  'G': printModals,
  '$': printSettings,
  'J': executeJog,
};

function printModals() {
  emulatorWrite("GC:G0 G54 G17 G21 G" + state.g91 + " G94 M5 M9 T0 F" + state.feed.toFixed(0) + " S0]");
}

function printStatus() {
  let status = "<" + state.status + "|";
  status += "Mpos:" + state.mx.toFixed(3) + "," + state.my.toFixed(3) + "," + state.mz.toFixed(3) + "," + state.ma.toFixed(3) + "|";
  status += "Bf:35,254|";
  status += "FS:" + state.realFeed.toFixed(0) + ",0|";
  status += "WCO:" + state.x0.toFixed(3) + "," + state.y0.toFixed(3) + "," + state.z0.toFixed(3) + "," + state.a0.toFixed(3) + ">";
  emulatorWrite(status);
}

function printSettings() {
  emulatorWrite("$0=10");
  emulatorWrite("$1=255");
  emulatorWrite("$2=0");
  emulatorWrite("$3=3");
  emulatorWrite("$4=0");
  emulatorWrite("$5=0");
  emulatorWrite("$6=0");
  emulatorWrite("$10=3");
  emulatorWrite("$11=0.010");
  emulatorWrite("$12=0.002");
  emulatorWrite("$13=0");
  emulatorWrite("$20=0");
  emulatorWrite("$21=1");
  emulatorWrite("$22=1");
  emulatorWrite("$23=8");
  emulatorWrite("$24=100.000");
  emulatorWrite("$25=1500.000");
  emulatorWrite("$26=250");
  emulatorWrite("$27=3.000");
  emulatorWrite("$30=12000");
  emulatorWrite("$31=550");
  emulatorWrite("$32=0");
  emulatorWrite("$100=320.000");
  emulatorWrite("$101=320.000");
  emulatorWrite("$102=400.000");
  emulatorWrite("$103=266.667");
  emulatorWrite("$110=4000.000");
  emulatorWrite("$111=4000.000");
  emulatorWrite("$112=1000.000");
  emulatorWrite("$113=3600.000");
  emulatorWrite("$120=300.000");
  emulatorWrite("$121=300.000");
  emulatorWrite("$122=300.000");
  emulatorWrite("$123=300.000");
  emulatorWrite("$130=400.000");
  emulatorWrite("$131=200.000");
  emulatorWrite("$132=100.000");
  emulatorWrite("$133=36000.000");
}

function parseWord(line, char) {
  let index = line.indexOf(char);
  if (index >= 0) return parseFloat(line.slice(index + 1));
  return undefined;
}

function parseWords(line) {
  line = line.toUpperCase();
  let words = {}; // g53, g91, x, y, z, a, f, l
  if (line.includes('G91')) words.g91 = 91;
  if (line.includes('G90')) words.g91 = 90;
  if (line.includes('G53')) words.g53 = true;
  words.x = parseWord(line, 'X');
  words.y = parseWord(line, 'Y');
  words.z = parseWord(line, 'Z');
  words.a = parseWord(line, 'A');
  words.f = parseWord(line, 'F');
  words.l = parseWord(line, 'L');

  return words;
}

function executeJog(line) {
  if (line.startsWith("$J=")) {
    const words = parseWords(line.slice(3));
    const g91 = words.g91 || state.g91;
    const feed = Math.max(words.f || state.feed, 1);
    let target = {mx: moveTarget.mx, my: moveTarget.my, mz: moveTarget.mz, ma: moveTarget.ma};
    let hasMove = false;

    if (words.x != undefined) {
      if (g91 == 91) target.mx += words.x;
      else if (words.g53) target.mx = words.x;
      else target.mx = words.x + state.x0;
      hasMove = true;
    }

    if (words.y != undefined) {
      if (g91 == 91) target.my += words.y;
      else if (words.g53) target.my = words.y;
      else target.my = words.y + state.y0;
      hasMove = true;
    }

    if (words.z != undefined) {
      if (g91 == 91) target.mz += words.z;
      else if (words.g53) target.mz = words.z;
      else target.mz = words.z + state.z0;
      hasMove = true;
    }

    if (words.a != undefined) {
      if (g91 == 91) target.ma += words.a;
      else if (words.g53) target.ma = words.a;
      else target.ma = words.a + state.a0;
      hasMove = true;
    }

    if (hasMove) {
      const dx = target.mx - moveTarget.mx;
      const dy = target.my - moveTarget.my;
      const dz = target.mz - moveTarget.mz;
      const da = target.ma - moveTarget.ma;
      const dist = Math.sqrt(dx*dx + dy*dy + dz*dz + da*da);
      target.time = dist * 60000 / feed;
      target.feed = feed;
      moveQueue.push(target);
      moveTarget.mx = target.mx;
      moveTarget.my = target.my;
      moveTarget.mz = target.mz;
      moveTarget.ma = target.ma;
    }
  }
}

function cancelJog() {
  moveQueue.length = 0;
  moveTarget.mx = state.mx;
  moveTarget.my = state.my;
  moveTarget.mz = state.mz;
  moveTarget.ma = state.ma;
}

function executeG10(line) {
  const words = parseWords(line.slice(3));
  if (words.l == 2) {
    if (words.x != undefined) {
      state.x0 = words.x;
    }
    if (words.y != undefined) {
      state.y0 = words.y;
    }
    if (words.z != undefined) {
      state.z0 = words.z;
    }
    if (words.a != undefined) {
      state.a0 = words.a;
    }
  }
  else if (words.l == 20) {
    if (words.x != undefined) {
      state.x0 = state.mx - words.x;
    }
    if (words.y != undefined) {
      state.y0 = state.my - words.y;
    }
    if (words.z != undefined) {
      state.z0 = state.mz - words.z;
    }
    if (words.a != undefined) {
      state.a0 = state.ma - words.a;
    }
  }
}

function executeReset() {
  emulatorWrite("Grbl 1.2i ['$' for help]");
  emulatorWrite("[MSG:'$H'|'$X' to unlock]");
}

function executeLine(line) {
  if (line[0] == '$') {
    const command = specialCommands[line[1]];
    if (command) {
      command(line);
    }
  }
  else if (line.startsWith('G10')) {
    executeG10(line);
  }
  setTimeout(() => emulatorWrite("ok"), 0);
}

function emulatorWrite(data) {
  port.port.emitData(data + "\r\n");
}

function emulatorRead(writeData, encoding, callback) {
  if (port.isOpen) {
    const data = writeData.toString();

    for (let i = 0; i < data.length; i++) {
      const chr = data.charCodeAt(i);
      const cmd = immediateCommands[chr];
      if (cmd !== undefined) {
        if (cmd !== null) cmd();
        continue;
      }

      if (chr == 13) continue; // \r

      if (chr == 10) { // \n
        executeLine(rxBuffer);
        rxBuffer = "";
        continue;
      }

      if (chr < 128) {
        rxBuffer += data[i];
      }
    }
  }

  return oldPortWrite(writeData, encoding, callback);
}

function emulatorLoop() {
  let dt = 100;
  while (dt > 0 && moveQueue.length > 0) {
    let move = moveQueue[0];
    state.realFeed = move.feed;
    if (move.time > dt) {
      let s = dt / move.time;
      state.mx = move.mx*s + state.mx*(1-s);
      state.my = move.my*s + state.my*(1-s);
      state.mz = move.mz*s + state.mz*(1-s);
      state.ma = move.ma*s + state.ma*(1-s);
      move.time -= dt;
      break;
    }
    else {
      dt -= move.time;
      state.mx = move.mx;
      state.my = move.my;
      state.mz = move.mz;
      state.ma = move.ma;
      moveQueue.shift();
    }
  }
  if (moveQueue.length > 0) {
    state.status = "Jog";
  }
  else {
    state.status = "Idle";
    state.realFeed = 0;
  }
}

function emulatorClose() {
  port = undefined;
  clearInterval(emulatorInterval);
  emulatorInterval = undefined;
  state.mx = 0;
  state.my = 0;
  state.mz = 0;
  state.ma = 0;
  state.x0 = 0;
  state.y0 = 0;
  state.z0 = 0;
  state.a0 = 0;
  state.g91 = 90;
  state.feed = 0;
  state.realFeed = 0;
  state.status = "Idle";
  cancelJog();
}

export function openEmulator() {
  SerialPortMock.binding.reset();
  SerialPortMock.binding.createPort("EMU", { echo: false, record: false });
  port = new SerialPortMock({path: "EMU", baudRate: 115200});

  oldPortWrite = port.write.bind(port);
  port.write = emulatorRead;
  port.on('close', emulatorClose);

  emulatorInterval = setInterval(emulatorLoop, 100);

  return port;
}
