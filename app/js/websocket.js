"use strict";

var socket, lastsysinfo;
var serverPort;
var serverURL;
var grblParams = {};
var waitingForStatus = false;
var openErrorDialogs = [];
var froBuffer = undefined, troBuffer = undefined;
var windowProgress = undefined;

var laststatus = {
  dummy: true,
  driver: {
    version: 0,
    ipaddress: '',
    platform: '',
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
      realSpindle: 0,
    },
    modals: {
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
    },
    probe: {x: 0.00, y: 0.00, z: 0.00, state: -1 },
    position: {
      work: {x: 0, y: 0, z: 0, a: 0},
      offset: {x: 0, y: 0, z: 0, a: 0},
      display: {x: 0, y: 0, z: 0, a: 0},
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
    connectionStatus: 0,
    runStatus: "",
    queue: 0,
    blocked: false,
    paused: false,
    interfaces: {
      type: "",
      ports: "",
      networkDevices: [],
      activePort: "",
    },
    alarm: "",
  },
  misc: {
    jobStatus: 0,
    trayIcon: false,
    trayIconStyle: "light",
    autoStart: false,
    enableUpdates: false,
    lastFilePath: "",
    spindleDelay: 0,
    laserMode: false,
    widgetCount: 0,
  },
};

const MAX_GCODE_IN_EDITOR = 20 * 1024 * 1024;

function printLogModern(icon, source, string, printLogCls) {
  if (document.getElementById('console') !== null) {
    if (string.isString) {
      string = string.replaceAll(/\r?\n/g, "<br>");
    }
    if ($('#console p').length > 300) {
      // remove oldest if already at 300 lines
      $('#console p').first().remove();
    }
    let template = '<p class="pf">';
    if (icon) {
      template += icon
    }
    const time = new Date();
    template += '<span class="fg-dark">[' + (time.getHours() < 10 ? '0' : '') + time.getHours() + ":" + (time.getMinutes() < 10 ? '0' : '') + time.getMinutes() + ":" + (time.getSeconds() < 10 ? '0' : '') + time.getSeconds() + ']</span> ';

    if (source) {
      template += "<span class='fg-darkRed'>[ " + source + " ] </span>"
    }
    else {
      template += "<span class='fg-darkRed'>[  ] </span>"
    }
    if (string) {
      template += "<span class='" + printLogCls + "'>" + string + "</span>"
    }
    $('#console').append(template);
    $('#console').scrollTop(($('#console')[0].scrollHeight - $('#console').height()) + 20);
  }
}

function printLog(string) {
  if (document.getElementById('console') !== null) {
    if (string.isString) {
      string = string.replaceAll(/\r?\n/g, "<br>");
    }
    if ($('#console p').length > 100) {
      // remove oldest if already at 300 lines
      $('#console p').first().remove();
    }
    let template = '<p class="pf">';
    const time = new Date();

    template += '<span class="fg-dark">[' + (time.getHours() < 10 ? '0' : '') + time.getHours() + ":" + (time.getMinutes() < 10 ? '0' : '') + time.getMinutes() + ":" + (time.getSeconds() < 10 ? '0' : '') + time.getSeconds() + ']</span> ';
    template += string;
    $('#console').append(template);
    $('#console').scrollTop(($('#console')[0].scrollHeight - $('#console').height()) + 20);
  }
}

function onGcodeUpload(gcode, gcodeCrc, gcodeName) {
  printLogModern('', "G-code parser", "Received new G-code", "fg-darkGreen");

  currentGcode = gcode;
  serverGcode = gcode;
  serverGcodeCrc = gcodeCrc;
  loadedFileName = gcodeName;
  setWindowTitle();

  if (gcode.length > MAX_GCODE_IN_EDITOR) {
    enableViaClass('.editorEnabled', false);
    editor.session.setValue(
`The G-code file ` + loadedFileName + ` is too large (` + (gcode.length / (1024*1024)).toFixed(1) + ` MB) to load into the G-code Editor.
If you need to edit it, please use a standalone text editing application and reload it.
The editor is currently disabled. You can click the Clear button to clear the current G-code and type a new program here.`);
    useEditor = false;
  }
  else {
    enableViaClass('.editorEnabled', true);
    editor.session.setValue(gcode);
    useEditor = true;
  }

  updateButtonTooltips();
  $('#reloadGcodeBtn').attr('disabled', !loadedFileName.includes('.'));
  parseGcodeInWebWorker(gcode);
  $('#controlTab').click()
  if (webgl) {
    activateContentTab('gcodeviewertab');
  }
  else {
    activateContentTab('gcodeeditortab');
  }
}

function onRecentFiles(recentFiles) {
  if (!isJogWidget) {
    $('#recentFilesList').nextAll().remove();

    let elements = ``;
    for (const file of recentFiles) {
      elements += `<li data-tippy-placement="right" data-tippy-content="` + file +`"><a href="#" onclick="reloadJobFile('` + file.replaceAll('\\', '\\\\') + 
        `')"><span class="fas fa-file-alt fg-darkGray icon"></span> ` + file.split(/[/\\]/).at(-1) + `</a></li>\n`;
    }
    $('#recentFilesList').after(elements);
    enableViaClass('#clearRecentBtn', recentFiles.length > 0);
  }
}

function onSysInfo(sysinfo) {
  if (sysinfo) {
    lastsysinfo = sysinfo;

    const mobo = sysinfo.hardware.motherboard.manufacturer + " " + sysinfo.hardware.motherboard.model;
    $('#mobospecs').html(mobo);

    const cpu = sysinfo.hardware.cpu[0].model;
    $('#cpuspecs').html(cpu);

    const gpu = sysinfo.hardware.gpu.length > 0 ? sysinfo.hardware.gpu[0].model + " (" + sysinfo.hardware.gpu[0].vram + "mb)" : "NONE";
    $('#gpuspecs').html(gpu);

    const memory = "Free: " + sysinfo.hardware.memory.free + " / Total: " + sysinfo.hardware.memory.total;
    $('#memoryspecs').html(memory);

    const operatingsys = sysinfo.operatingSystem.distro + " / " + sysinfo.operatingSystem.arch + " (" + sysinfo.operatingSystem.version + ")";
    $('#osspecs').html(operatingsys);

    const ipaddresses = sysinfo.network.flatMap((iface) => iface.addresses.map(addr => addr.address)).join(' / ');
    $('#ipspecs').html(ipaddresses);
  }
}

function onSocketConnect() {
  $('#websocketstatus').html("Connected")
}

function onSocketDisconnect() {
  console.log("WEBSOCKET DISCONNECTED")
  const icon = ''
  const source = "websocket"
  const string = "Disconnected. Groove Control probably quit or crashed"
  const printLogCls = "fg-darkRed"
  printLogModern(icon, source, string, printLogCls)
  $('#websocketstatus').html("Disconnected")
}

function onSocketData(data) {
  let toPrint = escapeHTML(data.response);

  let lineColor = "fg-dark"
  if (data.type == "error") {
    lineColor = "fg-darkRed"
  }
  else if (data.type == "success") {
    lineColor = "fg-darkGreen"
  }
  else if (data.type == "info") {
    lineColor = "fg-dark"
  }

  // look for grbl settings change and update grblparams variable
  // matches $number(s)=
  if (/^\$\d*=/.test(data.command) && data.response == 'ok') {
    grblSettings(data.command);
  }

  // Parse Grbl Settings Feedback
  if (data.response.startsWith('$')) {

    const key = data.response.split('=')[0].substr(1);
    let descr;
    if (grblSettingsTemplate[key] !== undefined) {
      descr = grblSettingsTemplate[key].title
    }
    else {
      descr = "unknown"
    }
    toPrint = data.response + "  ;" + descr
    const icon = ''
    const source = data.command
    const string = toPrint
    const printLogCls = lineColor
    printLogModern(icon, source, string, printLogCls)

    if (data.response.match(/\$(\d+)(=)/)) {
      grblSettings(data.response);
    }
  }
  else {
    const icon = ''
    const source = data.command
    const string = toPrint
    const printLogCls = lineColor
    printLogModern(icon, source, string, printLogCls)
  }

  if (data.response == 'ok' && data.command == '$$') {
    if (grblParams.$13 != '0') {
      const icon = '';
      const source = "$$";
      const string = "Grbl setting $13 is " + grblParams.$13 + ". It is recommended to set it to 0 for best accuracy.";
      const printLogCls = "fg-red";
      printLogModern(icon, source, string, printLogCls);
    }
    updateWidgetState();
  }
}

function onGrbl(firmware) {
  if (firmware.type != "grbl") return;
  grblParams = {};
  fluidncConfig = undefined;
  fluidncConfigYaml = undefined;
  setTimeout(function() {
    sendGcode(firmware.platform == "FluidNC" ? '$$\n$I\n$CD' : '$$\n$I');
  }, 500);

  $('#grblButtons').show();
  $('#firmwarename').html(firmware.platform);
  resetJogOverride();

  if (rotarySettings.fake && !disabledWarnings.fakeRotary) {
    const Axis = rotarySettings.orientation == 'y' ? 'X' : 'Y';
    metroTopDialog({
      clsDialog: 'dark',
      title: "<i class='fas fa-exclamation-triangle'></i> " + Axis + " Axis Disabled",
      content: `The ` + Axis + ` Axis is currently configured as rotary. The user interface for that axis` + 
  ` will be disabled, as it is being controlled by the buttons for the A axis.<br><br>` + 
  `Features that require full 3D movement like the Heightmap, Surfacing Wizard, and more are also disabled.<br><br>` +
        `<input id="disableFakeRotaryWarning" type="checkbox" data-role="checkbox" data-style="2" data-caption="Don't show this again"/>`,
      actions: [{
        caption: "Open Rotary Settings",
        cls: "js-dialog-close success",
        onclick: function() {
          showAppSettings('rotary');
        }
      },
      {
        caption: "OK",
        cls: "js-dialog-close warning",
        onclick: function() {
          if ($('#disableFakeRotaryWarning').prop('checked')) {
            disableWarning("fakeRotary");
          }
        }
      }]
    });
  }
}

function onJobComplete(data) {
  let runTime = undefined;
  if (data.isJob) {
    console.log("jobComplete", data)
    runTime = data.jobEndTime - data.jobStartTime; // in Milliseconds
    const timeRemaining = "DONE: " + msToTime(runTime);
    $('#timeRemaining').html(timeRemaining);
    updateWidgetState({timeRemaining: timeRemaining});
    let estimateTime = 0;
    if (gcodeObject && gcodeObject.userData != undefined) {
      estimateTime = gcodeObject.userData.totalTime; // in Minutes
    }
    const startDate = new Date(data.jobStartTime);
    const startDateString = startDate.toString();
    const endDate = new Date(data.jobEndTime);
    const endDateString = endDate.toString();
    let completionStatus = data.failed ? "incomplete" : "complete";
    console.log("Completed: " + completionStatus + " / Filename: " + loadedFileName + " / Estimated Runtime: " + minToTime(estimateTime) +
      " / Streaming Runtime: " + msToTime(runTime) + " / Start Date: " + startDateString + " / End Date: " + endDateString);
    const completedJob = {
      completed: !data.failed, // Did job complete?
      filename: loadedFileName, // File Name
      estruntime: estimateTime, // in Minutes
      streamruntime: runTime,
      startdate: data.jobStartTime,
      enddate: data.jobEndTime
    }
    storeJob(completedJob);
  }

  // With jobCompletedMsg Message
  if (data.jobCompletedMsg && data.jobCompletedMsg.length > 0) {
    if (data.jobStartTime && data.jobEndTime) {
      runTime = data.jobEndTime - data.jobStartTime;
      $('#completeMsgDiv').html("Job completed in " + msToTime(runTime) + "<hr>" + data.jobCompletedMsg);
    }
    else {
      $('#completeMsgDiv').html(data.jobCompletedMsg);
    }

    Metro.dialog.open("#completeMsgModal");
    // Focus Button
    setTimeout(function() {
      $('#jobCompleteBtnOk').focus();
    }, 200)

    const icon = '';
    const source = "Job Complete";
    const string = (runTime != undefined ? "Job completed in " + msToTime(runTime) : "Job completed") + " / " + data.jobCompletedMsg;
    const printLogCls = "fg-darkGreen";
    printLogModern(icon, source, string, printLogCls);
  }
  else if (data.jobStartTime && data.jobEndTime) {
    // Without jobCompletedMsg Message (Normal Job)
    const icon = '';
    const source = "Job Complete";
    const string = "Job completed in " + msToTime(runTime);
    const printLogCls = "fg-darkGreen";
    printLogModern(icon, source, string, printLogCls);
  }

  if (data.isJob) {
    let dataCopy = {...data};
    dataCopy.event = 'complete';
    grooveEvents.emit('job', dataCopy);
  }

  windowProgress = undefined;
}

function onJobStatus(data) {
  const line = data.sourceIndex;
  const total = data.sourceCount;
  let donepercent = total > 0 ? (line * 100) / total : 0;

  if (data.isJob) {
    if (laststatus.comms.connectionStatus == 3) {
      syncEditorLine(line + 1);
      setSettingNumber('gcodeLineNumber', line + 1); //recovery line number
    }

    if (gcodeObject) {
      const totalTime = gcodeObject.userData.totalTime;
      if (!isNaN(totalTime)) {
        const time = getGcodeLineTime(line);
        if (time != undefined) {
          donepercent = (time * 100) / totalTime;
          setGcodeSliceMinute(time);
        }
        const timeRemaining = msToTime(data.currentTime - data.startTime) + " / " + minToTime(totalTime);
        $('#timeRemaining').html(timeRemaining);
        updateWidgetState({timeRemaining: timeRemaining});
      }
    }
    if (line < total && donepercent > 99) {
      donepercent = 99;
    }
  }

  $('#progressbar').data('progress').val(donepercent);
  updateWidgetState({progress: donepercent});

  donepercent = Math.round(donepercent);
  if (windowProgress != donepercent) {
    socket.emit('jobProgress', donepercent);
    windowProgress = donepercent;
  }
  $('#gcodesent').html("Progress: " + line + " / " + total + " (" + donepercent + "%)");
}

function toastErrorAlarm(data) {
  const icon = '';
  const source = "ALARM";
  const string = data.message;
  const printLogCls = "fg-darkRed";
  printLogModern(icon, source, string, printLogCls);

  if (typeof addDlgContext != "undefined") {
    addDlgContext("alarm");
  }
  const dialog = metroTopDialog({
    clsDialog: 'dark',
    title: "<i class='fas fa-exclamation-triangle'></i> Grbl Alarm",
    content: "<i class='fas fa-exclamation-triangle fg-darkRed'></i>  " + string,
    onClose: function () {
      if (typeof removeDlgContext != "undefined") {
        removeDlgContext("alarm");
      }
    },
    actions: [{
        caption: "Clear Alarm",
        cls: "js-dialog-close alert closeAlarmBtn",
        onclick: function() {
          if (data.code != undefined) {
            socket.emit('clearAlarm', 2);
          }
        }
      },
      {
        caption: "Cancel",
        cls: "js-dialog-close",
        onclick: function() {}
      }
    ]
  });

  openErrorDialogs.push(dialog);

  setTimeout(function() {
    $('.closeAlarmBtn').focus();
  }, 200);
}

function toastError(data) {
  const icon = '';
  const source = "ERROR";
  const string = data.message;
  const printLogCls = "fg-darkRed";
  printLogModern(icon, source, string, printLogCls);

  const dialog = metroTopDialog({
    title: "<i class='fas fa-exclamation-triangle'></i> Grbl Error",
    content: "<i class='fas fa-exclamation-triangle fg-darkRed'></i>  " + string,
    clsDialog: 'dark',
    actions: [{
      caption: "OK",
      cls: "js-dialog-close alert closeErrorBtn",
      onclick: function() {
        if (data.code != undefined) {
          socket.emit('clearAlarm', 2);
        }
      }
    }]
  });
  openErrorDialogs.push(dialog);
  setTimeout(function() {
    $('.closeErrorBtn').focus();
  }, 200);
}

function errorsCleared(data) {
  if (data) {
    for (const dlg of openErrorDialogs) {
      Metro.dialog.close(dlg);
    }
    openErrorDialogs.length = 0;
  }
}

function onStatus(status) {
  let featuresChanged = false;
  let offsetChanged = false;
  let refreshPorts = laststatus.dummy;

  if (!laststatus.dummy) {

    featuresChanged = !_.isEqual(status.machine.firmware.features, laststatus.machine.firmware.features);
    offsetChanged = !_.isEqual(status.machine.position.offset, laststatus.machine.position.offset);

    if (!_.isEqual(status.comms.interfaces.ports, laststatus.comms.interfaces.ports)) {
      let string = "Detected a change in available ports: ";
      for (const port of status.comms.interfaces.ports) {
        string += "[" + port.path + "]";
      }

      if (status.comms.interfaces.ports.length == 0) {
        string += "[ No devices connected ]";
      }
      const icon = ''
      const source = "usb ports"
      const printLogCls = "fg-dark"
      printLogModern(icon, source, string, printLogCls)
      refreshPorts = true;
    }

    if (!_.isEqual(status.comms.interfaces.networkDevices, laststatus.comms.interfaces.networkDevices)) {
      let string = "Detected a change in IP devices: ";
      for (const device of status.comms.interfaces.networkDevices) {
        string += "[" + device.ip + "]"
      }

      if (status.comms.interfaces.networkDevices.length == 0) {
        string += "[ No IP devices ]"
      }
      const icon = ''
      const source = "network ports"
      //const string = string
      const printLogCls = "fg-dark"
      printLogModern(icon, source, string, printLogCls)
      refreshPorts = true;
    }
  }

  let statusMsg;
  if (status.comms.runStatus == "Pending") {
    statusMsg = "Controller: None";
  }
  else if (status.comms.runStatus == "Hold:0") {
    statusMsg = "Controller: Paused";
  }
  else if (status.comms.runStatus.startsWith("Door")) {
    const doorType = status.comms.runStatus.split(":")[1];
    statusMsg = "";
    if (doorType == 0) {
      statusMsg = "Door Closed: Ready to Resume";
    }
    if (doorType == 1) {
      statusMsg = "Door Open: Paused";
    }
    if (doorType == 2) {
      statusMsg = "Door Open: Tool Stopping";
    }
    if (doorType == 3 || doorType == 4) {
      statusMsg = "Door Closed: Tool Starting Up";
    }
  }
  else {
    statusMsg = "Controller: " + status.comms.runStatus;
  }
  $('#runStatus').html(statusMsg);

  updateDro(status);

  if (webgl && !isJogWidget && !simRunning) {
    if (disableConeInterpolation) {
      cone.position.x = status.machine.position.work.x;
      cone.position.y = status.machine.position.work.y;
      cone.position.z = status.machine.position.work.z;
      cone.position.a = status.machine.position.work.a;
    }
    else {
      cone.position.x = status.machine.position.display.x;
      cone.position.y = status.machine.position.display.y;
      cone.position.z = status.machine.position.display.z;
      cone.position.a = status.machine.position.display.a;
    }

    setViewMode(status.comms.connectionStatus == 3 || status.comms.connectionStatus == 4 ? 'job' : 'idle');
  }

  if (safeToUpdateSliders) {
    let data = status.machine.overrides.feedOverride;
    let slider = $('#fro').data('slider');
    if (slider.val() != data) {
      slider.val(data);
      const buffer = ((data - 10) * 100) / (200 - 10);
      if (froBuffer != undefined && Math.abs(froBuffer - buffer) <= 2) {
        froBuffer = undefined;
      }
      if (froBuffer == undefined) {
        slider.buff(buffer);
      }
    }

    data = status.machine.overrides.spindleOverride;
    slider = $('#tro').data('slider');
    if (slider.val() != data) {
      const buffer = ((data - 10) * 100) / (200 - 10);
      slider.val(data);
      if (troBuffer != undefined  && Math.abs(troBuffer - buffer) <= 2) {
        troBuffer = undefined;
      }
      if (troBuffer == undefined) {
        slider.buff(buffer);
      }
    }
  }

  let html;
  if (isJogWidget) {
    if (unit == "in") {
      html = (status.machine.overrides.realFeed / 25.4).toFixed(0) + " in/min";
    }
    else {
      html = status.machine.overrides.realFeed.toFixed(0) + " mm/min";
    }
  }
  else {
    if (unit == "in") {
      html = (status.machine.overrides.realFeed / 25.4).toFixed(0) + "<br>in/min";
    }
    else {
      html = status.machine.overrides.realFeed.toFixed(0) + "<br>mm/min";
    }
  }
  if ($('#realFeed').html() != html) {
    $('#realFeed').html(html);
  }
  if (isJogWidget) {
    html = status.machine.overrides.realSpindle.toFixed(0) + " rpm";
  }
  else {
    html = status.machine.overrides.realSpindle.toFixed(0) + "<br>rpm";
  }
  if ($('#realSpeed').html() != html) {
    $('#realSpeed').html(html);
  }

  // Windows Power Management
  if (status.driver.platform == "win32") {
    $('#powerSettingsCard').show();
    if (status.driver.powersettings.usbselectiveAC == false) {
      $('#selectivesuspendAC').removeClass('alert').addClass('success').html('DISABLED')
    }
    else if (status.driver.powersettings.usbselectiveAC == null) {
      $('#selectivesuspendAC').removeClass('success').addClass('alert').html('UNKNOWN')
    }
    else if (status.driver.powersettings.usbselectiveAC == true) {
      $('#selectivesuspendAC').removeClass('success').addClass('alert').html('ENABLED')
    }

    if (status.driver.powersettings.usbselectiveDC == false) {
      $('#selectivesuspendDC').removeClass('alert').addClass('success').html('DISABLED')
    }
    else if (status.driver.powersettings.usbselectiveDC == null) {
      $('#selectivesuspendDC').removeClass('success').addClass('alert').html('UNKNOWN')
    }
    else if (status.driver.powersettings.usbselectiveDC == true) {
      $('#selectivesuspendDC').removeClass('success').addClass('alert').html('ENABLED')
    }
  }
  else {
    $('#powerSettingsCard').hide();
  }

  $('#firmwareversionstatus').html(status.machine.firmware.platform + " " + status.machine.firmware.version + " (" + status.machine.firmware.date + ")");

  // Grbl Pins Input Status
  updatePinStatus($('#xpin'), status.machine.inputs.includes('X'), 'TRIGGERED', 'OFF');
  updatePinStatus($('#ypin'), status.machine.inputs.includes('Y'), 'TRIGGERED', 'OFF');
  updatePinStatus($('#zpin'), status.machine.inputs.includes('Z'), 'TRIGGERED', 'OFF');
  updatePinStatus($('#apin'), status.machine.inputs.includes('A'), 'TRIGGERED', 'OFF');
  updatePinStatus($('#prbpin'), status.machine.inputs.includes('P'), 'TRIGGERED', 'OFF');
  updatePinStatus($('#doorpin'), status.machine.inputs.includes('D'), 'DOOR OPEN', 'DOOR CLOSED');
  updatePinStatus($('#holdpin'), status.machine.inputs.includes('H'), 'HOLD:ON', 'HOLD:OFF');
  updatePinStatus($('#resetpin'), status.machine.inputs.includes('R'), 'RST:ON', 'RST:OFF');
  updatePinStatus($('#startpin'), status.machine.inputs.includes('S'), 'START:ON', 'START:OFF');

  $('#driverver').html("v" + status.driver.version);
  if (!status.machine.firmware.type) {
    $('#firmwarever').html("NOCOMM");
  }
  else {
    $('#firmwarever').html(status.machine.firmware.type + " v" + status.machine.firmware.version);
  }
  $('#commblocked').html(status.comms.blocked ? "BLOCKED" : "Ready");
  let string = '';
  switch (status.comms.connectionStatus) {
    case 0:
      string += "Not Connected";
      break;
    case 2:
      string += "Connected";
      break;
    case 3:
      string += "Streaming";
      break;
    case 4:
      string += "Paused";
      break;
    case 5:
      string += "Alarmed";
      break;

  }
  $('#commstatus').html(string);
  $('#drvqueue').html(status.comms.queue);

  // Only allow jogging during idle
  $('.jogbtn').attr('disabled', status.comms.connectionStatus != 2);
  $('.dro').attr('disconnected', status.comms.connectionStatus < 2);

  // Allow typing on the console only during idle or alarm
  $('#command, #sendCommand').attr('disabled', status.comms.connectionStatus != 2 && status.comms.connectionStatus != 5);

  // Set the Connection Toolbar option
  if (isJogWidget) {
    setJogWidget(status.comms.connectionStatus, status);
  }
  else {
    setConnectBar(status.comms.connectionStatus, status);
    setControlBar(status.comms.connectionStatus, status);
  }
  $('#cancelJogBtn').css('visibility', (status.comms.connectionStatus == 2 && status.comms.runStatus == "Jog") ? 'visible' : 'hidden');
  $('.navbell').toggle(status.comms.connectionStatus == 5);
  if (status.comms.connectionStatus == 0) {
    $('#grblButtons').hide();
    $('#firmwarename').html('');
    if (laststatus.comms.connectionStatus != 0) {
      $('#grblconfig').empty();
      if ($('#grblPanel').is(':visible')) {
        $('#controlTab').click();
      }
    }
  }

  enableViaClass('#resetGrblBtn, #section-grbl .group:not(.estop)', status.comms.connectionStatus != 3 && status.comms.connectionStatus != 4);
  enableViaClass('#grblMetroTable', status.comms.connectionStatus != 3 && status.comms.connectionStatus != 4 && status.machine.firmware.platform != "FluidNC");

  if (laststatus.dummy || status.machine.modals.coordinatesys != laststatus.machine.modals.coordinatesys) {
    $('.wcsText').html(status.machine.modals.coordinatesys)
    addRemoveClass($('#wcsItemG54'), 'checked', status.machine.modals.coordinatesys == "G54");
    addRemoveClass($('#wcsItemG55'), 'checked', status.machine.modals.coordinatesys == "G55");
    addRemoveClass($('#wcsItemG56'), 'checked', status.machine.modals.coordinatesys == "G56");
    addRemoveClass($('#wcsItemG57'), 'checked', status.machine.modals.coordinatesys == "G57");
    addRemoveClass($('#wcsItemG58'), 'checked', status.machine.modals.coordinatesys == "G58");
    addRemoveClass($('#wcsItemG59'), 'checked', status.machine.modals.coordinatesys == "G59");
    $('#wcsCopyG54').toggle(status.machine.modals.coordinatesys != "G54");
    $('#wcsCopyG55').toggle(status.machine.modals.coordinatesys != "G55");
    $('#wcsCopyG56').toggle(status.machine.modals.coordinatesys != "G56");
    $('#wcsCopyG57').toggle(status.machine.modals.coordinatesys != "G57");
    $('#wcsCopyG58').toggle(status.machine.modals.coordinatesys != "G58");
    $('#wcsCopyG59').toggle(status.machine.modals.coordinatesys != "G59");
    updateWcsHistory(status.machine.modals.coordinatesys);
  }

  // Enable or disable 4th axis UI elements
  $('.4thaxis-present').toggle(status.machine.has4thAxis);
  if (isJogWidget) {
    const showRotaryControls = widgetState.showRotaryControls;
    $('.4thaxis-active').toggle(showRotaryControls);
    const width = showRotaryControls ? '268px' : '195px';
    if ($('#jogcell').css('width') != width) {
      $('#jogcell').css('width', width);
      $('#jro').data('slider').val($('#jro').data('slider').val());
    }
  }
  else {
    const showRotaryControls = status.comms.connectionStatus >= 2 && !disable4thAxis && (status.machine.has4thAxis || rotarySettings.fake);
    if (showRotaryControls != commonWidgetState.showRotaryControls) {
      updateWidgetState({showRotaryControls: showRotaryControls});
    }
    $('.4thaxis-active').toggle(showRotaryControls);
    $('#jogcell').css('max-width', showRotaryControls ? '435px' : '348px');
  }
  const showAPin = (status.comms.connectionStatus < 2 || status.machine.has4thAxis) && rotarySettings.enableLimitSwitch;
  addRemoveClass($('#apinRow').toggle(showAPin), 'hidden', !showAPin);

  if (!isJogWidget && (laststatus.dummy || laststatus.misc.trayIcon != status.misc.trayIcon) &&
      (status.driver.platform == 'win32' || status.driver.platform == 'linux')) {
    setTooltip('#mainCloseBtn', status.misc.trayIcon ? "Close to Tray" : "Close");
  }

  if (!isJogWidget && (laststatus.dummy || laststatus.comms.interfaces.activePort != status.comms.interfaces.activePort)) {
    $('#activeportstatus').html(status.comms.interfaces.activePort || "none");
    setWindowTitle(status);
  }

  const resetWidgetJog = isJogWidget && status.comms.connectionStatus > 0 && laststatus.comms.connectionStatus == 0;

  const firstStatus = laststatus.dummy;
  laststatus = status;

  if (!isJogWidget && webgl && (featuresChanged || offsetChanged)) {
    updateMachineCoordinates();
  }

  if (featuresChanged) {
    updateGotoLimits();
    updateHomeAxes();
  }

  evaluateXJogDisable();
  evaluateYJogDisable();

  waitingForStatus = false;
  if (firstStatus) {
    onFirstStatus(status);
  }
  if (refreshPorts) {
    populatePortsMenu();
  }
  if (resetWidgetJog) {
    resetJogOverride(); // in case the widget gets the grblParams update before the status becomes > 0
  }
}

function onFeatures(data) {
  if (laststatus.machine.firmware.platform != "grblHAL") {
    $('.servo-active').toggle(data.includes('Q')); // the grblHAL case is handled by setting $33
  }
  $('#menuMisting').toggle(data.includes('M'));
}

function initSocket() {
  let room;
  if (window.location.protocol == "http:") {
    // the jog widget uses the http: protocol already, so just use the default server settings
    serverURL = '';
    room = "widget";
  }
  else {
    // the desktop app uses the file: protocol, so it needs to construct the correct url to access the server
    const urlParams = new URLSearchParams(window.location.search);
    serverPort = urlParams.get("port");
    serverURL = "http://localhost:" + serverPort;
    room = "app";
  }
  socket = io.connect(serverURL, {timeout: 60000, auth: {room: room}});
  const icon = ''
  const source = "Welcome"
  const string = "Groove Control Started Successfully"
  const printLogCls = "fg-darkGreen"
  printLogModern(icon, source, string, printLogCls)

  socket.on('connect', onSocketConnect);

  socket.on('disconnect', onSocketDisconnect);

  socket.on('status', onStatus);

  socket.on('features', onFeatures);

  socket.on('toastErrorAlarm', toastErrorAlarm);

  socket.on('toastError', toastError);

  socket.on('errorsCleared', errorsCleared);

  if (!isJogWidget) {
    socket.on('grbl', onGrbl);

    socket.on('sysinfo', onSysInfo);

    socket.on('fluidncConfig', setFluidNcConfig);

    socket.on('data', onSocketData);

    socket.on('gcodeupload', function(data) { onGcodeUpload(data.gcode, data.gcodeCrc, data.gcodeName); });

    socket.on('showSettings', showAppSettings);

    socket.on('recentFiles', onRecentFiles);

    socket.on('jobStatus', onJobStatus);

    socket.on('jobComplete', onJobComplete);

    socket.on('captureWcsHistory', function(data) {
     captureWcsHistoryInternal(data.position, data.wcs, data.name, data.tooltip, data.isRunJob);
    });

    socket.on('widget', onWidgetCommand);

    $('#sendCommand').on('click', function() {
      const commandValue = $('#command').val();
      sendGcode(commandValue);
    });

    $('#command').on('keypress', function(e) {
      if (e.which === 13) {
        $(this).attr('disabled', 'disabled');
        const commandValue = $('#command').val();
        sendGcode(commandValue);
        $('#command').val('');
        $(this).removeAttr('disabled');
      }
    });
  }
}

function scanNetwork() {

  const currentIp = laststatus.driver.ipaddress.split(".")
  const scanTemplate = `
  <div class="row mt-2">
    <div class="cell-md-12 mb-1">
      Enter the IP address range to scan for devices.  <p>
      <small>Warning: This may disconnect other running instances / open connections to/from other devices</small>
    </div>
  </div>
  <hr>
  <div class="row mt-2">
    <div class="cell-md-3 mb-1">IP Range</div>
    <div class="cell-md-9 mb-1">
      <form class="inline-form">
        <input id="scanIp1" type="number" data-clear-button="false" style="width: 80px;" data-append="." data-editable="true" value="` + currentIp[0] + `">.
        <input id="scanIp2" type="number" data-clear-button="false" style="width: 80px;" data-append="." data-editable="true" value="` + currentIp[1] + `">.
        <input id="scanIp3" type="number" data-clear-button="false" style="width: 80px;" data-append="." data-editable="true" value="` + currentIp[2] + `">.
        <input type="text" readonly disabled value="1-254" data-clear-button="false"  style="width: 80px;" data-editable="true">
      </form>
    </div>
  </div>
  `

  Metro.dialog.create({
    title: "<i class='fas fa-network-wired fa-fw'></i> Network Scan",
    content: scanTemplate,
    toTop: true,
    width: '75%',
    clsDialog: 'dark',
    actions: [{
      caption: "Start Scan",
      cls: "js-dialog-close success",
      onclick: function() {
        const network = $('#scanIp1').val() + '.' + $('#scanIp2').val() + '.' + $('#scanIp3').val();
        const range = network + ".1-" + network + ".254"
        socket.emit('scannetwork', range)
        $('#controlTab').click();
        activateContentTab('consoletab');
      }
    }, {
      caption: "Cancel",
      cls: "js-dialog-close",
      onclick: function() {}
    }]
  });

}

function selectPort(port) {
  activateContentTab('consoletab');
  if (port == undefined) {
    port = $('#portUSB').val()
  }
  let data;
  if (/^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/.test(port)) {
    data = {
      ip: port,
      port: false,
      baud: false,
      type: "telnet"
    };
    setSettingString('lastip', port);
  }
  else {
    data = {
      port: port,
      baud: 115200,
      type: "usb"
    };
  }
  if (port.length > 1) {
    socket.emit('connectTo', data);
    setSettingString('lastGrblPort', port);
  }
  else {
    printLog("[connect] No Ports/IP selected/entered")
  }
};

function closePort() {
  socket.emit('closePort');
  $('#controlTab').click();
  activateContentTab('consoletab');
}

function populatePortsMenu() {
  const lastGrblPort = getSettingString('lastGrblPort', "");
  let foundPort = false;
  let response = ``
  if (laststatus.comms.interfaces.ports.length == 0) {
    response += `<optgroup label="USB/Serial Ports">`
    response += `<option value="">No USB/Serial Ports</option>`
  }
  else {
    response += `<optgroup label="USB Ports">`
    for (const port of laststatus.comms.interfaces.ports) {
      response += `<option value="` + port.path + `">` + port.path.replace("/dev/tty.", "") + (port.note ? ": " + port.note : "") + `</option>`;
      if (lastGrblPort == port.path) {
        foundPort = true;
      }
    }
  }
  response += `</optgroup>`

  // Add the Network Ports to the list then populate the Machine Connection selection
  if (laststatus.comms.interfaces.networkDevices.length == 0) {
    response += `<optgroup label="Network Ports">`
    response += `<option value="">No Network Ports</option>`
  }
  else {
    response += `<optgroup label="Network Ports">`
    for (const device of laststatus.comms.interfaces.networkDevices) {
      const name = device.ip;
      if (device.type) {
        response += `<option value="` + name + `">` + name + " [ " + device.type + ` ]</option>`;
      }
      else {
        response += `<option value="` + name + `">` + name + `</option>`;
      }
      if (lastGrblPort == name) {
        foundPort = true;
      }
    };
  }
  response += `</optgroup>`
  const select = $('#portUSB').data('select');
  select.data(response);
  if (foundPort) {
    select.val(lastGrblPort);
  }

  $('#portUSB').parent('.select').removeClass('disabled')
  $('#connectBtn').attr('disabled', false);
}

function sendGcode(gcode) {
  if (gcode) {
    socket.emit('runCommand', gcode);
  }
}

function feedOverride(step) {
  if (laststatus.comms.connectionStatus >= 2) {
    socket.emit('feedOverride', step);
    froBuffer = ((step - 10) * 100) / (200 - 10);
    $('#fro').data('slider').buff(froBuffer);
  }
}

function spindleOverride(step) {
  if (laststatus.comms.connectionStatus >= 2) {
    socket.emit('spindleOverride', step);
    troBuffer = ((step - 10) * 100) / (200 - 10);
    $('#tro').data('slider').buff(troBuffer);
  }
}

function spindleDelay(sec) {
  if (socket) {
    socket.emit('spindleDelay', sec);
  }
}

function pauseSpindle() {
  if (socket) {
    socket.emit('serialInject', String.fromCharCode(0x84)); // unlike 0x9E (stop spindle), 0x84 (door opened) inserts a delay after the spindle starts up

    if (!disabledWarnings.pauseSpindleDlg) {
      Metro.dialog.create({
        clsDialog: 'dark',
        title: "<i class='fas fa-exclamation-triangle'></i> Spindle Paused",
        content: `The spindle will automatically turn back on when the job is resumed.<br>The movement will continue a few seconds later.<br><br>` +
          `<input id="disablePauseSpindleDlg" type="checkbox" data-role="checkbox" data-style="2" data-caption="Don't show this again"/>`,
        actions: [{
          caption: "OK",
          cls: "js-dialog-close",
          onclick: function() {
            if ($('#disablePauseSpindleDlg').prop('checked')) {
              disableWarning("pauseSpindleDlg");
            }
          }
        }]
      });
    }
  }
}

function escapeHTML(html) {
  return document.createElement('div').appendChild(document.createTextNode(html)).parentNode.innerHTML;
}

function msToTime(milliseconds) {
  let seconds = Math.round(milliseconds / 1000);
  let minutes = Math.floor(seconds / 60);
  let hours = Math.floor(minutes / 60);
  seconds %= 60;
  minutes %= 60;

  hours = (hours < 10) ? "0" + hours : hours;
  minutes = (minutes < 10) ? "0" + minutes : minutes;
  seconds = (seconds < 10) ? "0" + seconds : seconds;

  return hours + "h:" + minutes + "m:" + seconds + "s";
}

function minToTime(minutes) {
  minutes = Math.round(minutes);
  let hours = Math.floor(minutes / 60);
  minutes %= 60;

  hours = (hours < 10) ? "0" + hours : hours;
  minutes = (minutes < 10) ? "0" + minutes : minutes;

  return hours + "h:" + minutes + "m";
}
