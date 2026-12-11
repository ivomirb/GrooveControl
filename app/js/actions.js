"use strict";

var dlgContext = {};

const inputActions = [
  { // Activate Joystick Jog
    name: "analogJogActivate",
    friendlyName: "Activate Joystick Move",
    label: `Activate Joystick Move<br><span class="text-small">Click to activate joysticks</span>`,
    defaultKey: "",
    buttondown: activateAnalogJog,
    gamepad: true,
    dlgContext: "probe",
  },

  { // Precise Joystick Move (25% speed)
    name: "analogJogPrecise",
    friendlyName: "Precise Joystick Move",
    label: `Precise Joystick Move<br><span class="text-small">Press and hold to move at 25% speed</span>`,
    defaultKey: "",
    gamepad: true,
    singleKey: true,
  },

  { // Combo Button
    name: "combo",
    friendlyName: "Combo Button",
    label: `Combo Button<br><span class="text-small">Press and hold for 2-button combos</span>`,
    defaultKey: "",
    gamepad: true,
    singleKey: true,
  },

    { // X-
    name: "xM",
    friendlyName: "Jog X-",
    label: `<i class="fas fa-arrow-left fg-red fa-fw"></i> Jog X-`,
    defaultKey: "left",
    keydown: () => { jogKeyDown("xM") },
    keyup: () => { jogKeyUp("xM") },
    dlgContext: "probe",
  },

  { // X+
    name: "xP",
    friendlyName: "Jog X+",
    label: `<i class="fas fa-arrow-right fg-red fa-fw"></i> Jog X+`,
    defaultKey: "right",
    keydown: () => { jogKeyDown("xP") },
    keyup: () => { jogKeyUp("xP") },
    dlgContext: "probe",
  },

  { // Y-
    name: "yM",
    friendlyName: "Jog Y-",
    label: `<i class="fas fa-arrow-down fg-green fa-fw"></i> Jog Y-`,
    defaultKey: "down",
    keydown: () => { jogKeyDown("yM") },
    keyup: () => { jogKeyUp("yM") },
    dlgContext: "probe",
  },

  { // Y+
    name: "yP",
    friendlyName: "Jog Y+",
    label: `<i class="fas fa-arrow-up fg-green fa-fw"></i> Jog Y+`,
    defaultKey: "up",
    keydown: () => { jogKeyDown("yP") },
    keyup: () => { jogKeyUp("yP") },
    dlgContext: "probe",
  },

  { // Z-
    name: "zM",
    friendlyName: "Jog Z-",
    label: `<i class="fas fa-arrow-down fg-blue fa-fw"></i>Jog Z-`,
    defaultKey: "pagedown",
    keydown: () => { jogKeyDown("zM") },
    keyup: () => { jogKeyUp("zM") },
    dlgContext: "probe",
  },

  { // Z+
    name: "zP",
    friendlyName: "Jog Z+",
    label: `<i class="fas fa-arrow-up fg-blue fa-fw"></i> Jog Z+`,
    defaultKey: "pageup",
    keydown: () => { jogKeyDown("zP") },
    keyup: () => { jogKeyUp("zP") },
    dlgContext: "probe",
  },

  { // A-
    name: "aM",
    friendlyName: "Jog A-",
    label: `<i class="fas fa-undo fg-orange fa-fw"></i> Jog A-`,
    defaultKey: "1",
    keydown: () => { jogKeyDown("aM") },
    keyup: () => { jogKeyUp("aM") },
  },

  { // A+
    name: "aP",
    friendlyName: "Jog A+",
    label: `<i class="fas fa-redo fg-orange fa-fw"></i> Jog A+`,
    defaultKey: "2",
    keydown: () => { jogKeyDown("aP") },
    keyup: () => { jogKeyUp("aP") },
  },

  { // Toggle Jog Mode
    name: "jogToggleMode",
    friendlyName: "Toggle Continuous Jog",
    label: `<i class="fas fa-running fg-openbuilds fa-fw"></i> Toggle Continuous Jog`,
    defaultKey: "/",
    keydown: jogToggleMode,
  },

  { // Increase Step Size
    name: "stepP",
    friendlyName: "Increase Step Size",
    label: `<i class="fas fa-plus fg-openbuilds fa-fw"></i> Increase Step Size<br><span class="text-small">For Incremental Jogging</span>`,
    defaultKey: "+",
    keydown: () => { jogStepSize(1); },
  },

  { // Decrease Step Size
    name: "stepM",
    friendlyName: "Decrease Step Size",
    label: `<i class="fas fa-minus fg-openbuilds fa-fw"></i> Decrease Step Size<br><span class="text-small">For Incremental Jogging</span>`,
    defaultKey: "-",
    keydown: () => { jogStepSize(-1); },
  },

  { // Increase Jog Speed
    name: "jogSpeedM",
    friendlyName: "Increase Jog Speed",
    label: `<i class="fas fa-fast-forward fg-openbuilds fa-fw"></i> Increase Jog Speed`,
    defaultKey: "0",
    keydown: () => {
      const currentJogOverride = $('#jro').data('slider').val();
      jogOverride(Math.max(currentJogOverride - 10, 10));
    },
  },

  { // Decrease Jog Speed
    name: "jogSpeedP",
    friendlyName: "Decrease Jog Speed",
    label: `<i class="fas fa-fast-backward fg-openbuilds fa-fw"></i> Decrease Jog Speed`,
    defaultKey: ".",
    keydown: () => {
      const currentJogOverride = $('#jro').data('slider').val();
      jogOverride(Math.min(currentJogOverride + 10, 100))
    },
  },

  { // Stop Jog
    name: "jogstop",
    friendlyName: "Stop Jog",
    label: `<i class="fas fa-times-circle fg-red fa-fw"></i> Stop Jog`,
    defaultKey: "*",
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus == 2 && laststatus.comms.runStatus == "Jog") {
        socket.emit('stop', 'jog');
      }
    },
  },

  { // Abort
    name: "estop",
    friendlyName: "Abort",
    label: `<i class="far fa-hand-paper fg-red fa-fw"></i> Abort`,
    defaultKey: "esc",
    keydown: () => {
      const icon = "";
      const source =  "keyboard";
      const string = "Abort requested";
      const printLogCls = "fg-red";
      printLogModern(icon, source, string, printLogCls);
      socket.emit('stop', 'abort');
    },
    buttondown: () => {
      const icon = "";
      const source =  "gamepad";
      const string = "Abort requested";
      const printLogCls = "fg-red";
      printLogModern(icon, source, string, printLogCls);
      socket.emit('stop', 'abort');
    },
  },

  { // Clear Alarm
    name: "unlockAlarm",
    friendlyName: "Unlock Alarm",
    label: `<i class="fas fa-bell fg-openbuilds fa-fw"></i> Unlock Alarm`,
    defaultKey: "end",
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus == 5) {
        socket.emit('clearAlarm', 2);
      }
    },
    dlgContext: "alarm",
  },

  { // Start, Pause, Resume
    name: "playpause",
    friendlyName: "Run/Pause",
    label: `<i class="fas fa-play fg-openbuilds fa-fw"></i> Run / <i class="fas fa-pause fg-openbuilds fa-fw"></i> Pause`,
    defaultKey: "space",
    hold: true,
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus == 2) {
        const hasJob = (useEditor && editor && editor.session.getLength() > 1) || (!useEditor && currentGcode != "");
        const doorOpen = laststatus.machine.inputs.includes('D');
        if (hasJob && !doorOpen) {
          runJobFile();
        }
      } else if (laststatus && laststatus.comms.connectionStatus == 3 && laststatus.misc.jobStatus != 2) {
        socket.emit('pause', true);
      } else if (laststatus && laststatus.comms.connectionStatus == 4) {
        socket.emit('resume', true);
      }
    },
  },

  { // Stop
    name: "stop",
    friendlyName: "Stop",
    label: `<i class="fas fa-stop fg-openbuilds fa-fw"></i> Stop`,
    defaultKey: "y",
    keydown: () => {
      if (laststatus && (laststatus.comms.connectionStatus == 3 || laststatus.comms.connectionStatus == 4)) {
        socket.emit('stop', 'stop');
      }
    },
  },

  // Probe
  {
    name: "probe",
    friendlyName: "Probe",
    label: `<i class="fas fa-podcast fa-rotate-180 fg-openbuilds fa-fw"></i> Probe`,
    defaultKey: "z",
    keydown: advanceProbeSequence,
    dlgContext: "probe",
  },

  { // Check Size
    name: "checkSize",
    friendlyName: "Check Size",
    label: `<i class="far fa-square fg-openbuilds fa-fw"></i> Check Size`,
    defaultKey: "",
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus == 2 && gcodeObject) {
        checkSize();
      }
    },
    hold: true,
  },

  { // Home All
    name: "home",
    friendlyName: "Home",
    label: `<i class="fas fa-home fg-openbuilds fa-fw"></i> Home`,
    defaultKey: "home",
    keydown: () => {
      if (laststatus && (laststatus.comms.connectionStatus == 2 || laststatus.comms.connectionStatus == 5) && grblParams.$22 != 0) {
        smartHome();
      }
    },
    hold: true,
  },

  { // Set zero XYZ
    name: "setzeroxyz",
    friendlyName: "Set XYZ Zero",
    label: `<i class="fas fa-crosshairs fg-openbuilds fa-fw"></i> Setzero XYZ`,
    defaultKey: "insert",
    keydown: () => {
      captureWcsHistory('Before <b>Set Zero XYZ</b>');
      sendGcode('G10 P0 L20 X0 Y0 Z0');
    },
    hold: true,
  },

  { // Go to zero XYZ
    name: "gotozeroxyz",
    friendlyName: "Goto XYZ Zero",
    label: `<i class="fas fa-chart-line fg-openbuilds fa-fw"></i> Goto XYZ Zero`,
    defaultKey: "del",
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus == 2) {
        sendGcode("$J=G90 G21 Z5 F" + jogRate.z);
        sendGcode("$J=G90 G21 X0 Y0 F" + jogRate.x);
        sendGcode("$J=G90 G21 Z0 F" + jogRate.z);
      }
    },
    hold: true,
  },

  { // Increase Feedrate Override
    name: "froInc",
    friendlyName: "Increase Feed",
    label: `<i class="fas fa-level-up-alt fg-openbuilds fa-fw"></i> Increase Feed`,
    defaultKey: "q",
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus >= 2) {
        feedOverride(laststatus.machine.overrides.feedOverride + 10);
      }
    },
  },

  { // Decrease Feedrate Override
    name: "froDec",
    friendlyName: "Decrease Feed",
    label: `<i class="fas fa-level-down-alt fg-openbuilds fa-fw"></i> Decrease Feed`,
    defaultKey: "a",
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus >= 2) {
        feedOverride(laststatus.machine.overrides.feedOverride - 10);
      }
    },
  },

  { // Increase Tool Speed Override
    name: "troInc",
    friendlyName: "Increase Speed",
    label: `<i class="far fa-hand-point-up fg-openbuilds fa-fw"></i> Increase Speed`,
    defaultKey: "w",
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus >= 2) {
        spindleOverride(laststatus.machine.overrides.spindleOverride + 10);
      }
    },
  },

  { // Decrease Tool Speed Override
    name: "troDec",
    friendlyName: "Decrease Speed",
    label: `<i class="far fa-hand-point-down fg-openbuilds fa-fw"></i> Decrease Speed`,
    defaultKey: "s",
    keydown: () => {
      if (laststatus && laststatus.comms.connectionStatus >= 2) {
        spindleOverride(laststatus.machine.overrides.spindleOverride - 10);
      }
    },
  },

  { // Open File
    name: "openFile",
    friendlyName: "Open File",
    label: `<i class="fas fa-folder-open fg-openbuilds fa-fw"></i> Open File`,
    defaultKey: "ctrl+o",
    keydown: loadJobFile,
  },

  { // Reload File
    name: "reloadFile",
    friendlyName: "Reload File",
    label: `<i class="fas fa-undo-alt fg-openbuilds fa-fw"></i> Reload File`,
    defaultKey: "ctrl+r",
    keydown: reloadJobFile,
  },
];

const shortcutTooltips = [
  {
    id: "#xP, #probexP",
    tooltip2: "$xP",
  },
  {
    id: "#xM, #probexM",
    tooltip2: "$xM",
  },
  {
    id: "#yP, #probeyP",
    tooltip2: "$yP",
  },
  {
    id: "#yM, #probeyM",
    tooltip2: "$yM",
  },
  {
    id: "#zP, #probezP",
    tooltip2: "$zP",
  },
  {
    id: "#zM, #probezM",
    tooltip2: "$zM",
  },
  {
    id: "#aP",
    tooltip2: "$aP",
  },
  {
    id: "#aM",
    tooltip2: "$aM",
  },
  {
    id: '#toggleJogMode',
    tooltip: "Toggle between Incremental and Continuous jog",
    tooltip2: "$jogToggleMode",
  },
  {
    id: '#dist01label, #dist1label, #dist10label, #dist100label',
    tooltip: "Select step size for incremental jog",
    tooltip2: "Decrease $stepM<br>Increase $stepP",
  },
  {
    id: '#cancelJogBtn',
    tooltip: "Stop a jog move in progress",
    tooltip2: "$jogstop",
  },
  {
    id: '#jrocell',
    tooltip: "Jog speed",
    tooltip2: "Decrease $jogSpeedM<br>Increase $jogSpeedP",
  },
  {
    id: '#frocell',
    tooltip: "Feed rate override",
    tooltip2: "Decrease $froDec<br>Increase $froInc",
  },
  {
    id: '#trocell',
    tooltip: "Tool speed override",
    tooltip2: "Decrease $troDec<br>Increase $troInc",
  },
  {
    id: '#runBtnDiv',
    tooltip: "Start the job",
    tooltip2: "$playpause",
  },
  {
    id: '#resumeBtnDiv',
    tooltip: "Resume the paused job",
    tooltip2: "$playpause",
  },
  {
    id: '#pauseBtnDiv',
    tooltip: "Pause the running job",
    tooltip2: "$playpause",
  },
  {
    id: '#stopBtnDiv',
    tooltip: "Stop the running job",
    tooltip2: "$stop",
  },
  {
    id: '#abortBtn, #abortBtn2, #abortBtn3',
    tooltip: "Emergency stop",
    tooltip2: "$estop",
  },
  {
    id: '#unlockBtnDiv, #unlockBtn2Div, #unlockBtn3Div',
    tooltip: "Clear the alarm and unlock the controller",
    tooltip2: "$unlockAlarm",
  },
  {
    id: "#grblProbeMenuDiv",
    tooltip: "Open the Probe dialog",
    tooltip2: "$probe",
  },
  {
    id: "#confirmNewProbeBtn",
    tooltip2: "Confirm Probe Position<br>$probe",
  },
  {
    id: "#runNewProbeBtn",
    tooltip: "Run Probe Sequence",
    tooltip2: "$probe",
  },
  {
    id: '#chkSizeDiv',
    tooltip: "Outlines the XY bounding area of the current job by jogging around the perimeter<br><b>Safety tip:</b> Before you run this, raise the spindle to a sufficient height to avoid any obstacles",
    tooltip2: "$checkSize",
  },
  {
    id: '#homeBtnDiv',
    tooltip: "Home all axes",
    tooltip2: "$home",
  },
  {
    id: '#setZeroXYZ',
    tooltip: "Zero X, Y and Z",
    tooltip2: "$setzeroxyz",
  },
  {
    id: '#gotozeroWPosHotkey',
    menu: "$gotozeroxyz",
  },
  {
    id: '#openGcodeBtn',
    tooltip: "Open a G-code file",
    tooltip2: "$openFile",
  },
  {
    id: '#reloadGcodeDiv',
    tooltip: "Reload the last G-Code file",
    tooltip2: "$reloadFile",
  },
];

// returns "" if one more more hotkey is not set
function replaceHotkeyTokens(tooltip, forMenu) {
  for (const action of inputActions) {
    const token = '$' + action.name;
    if (tooltip.includes(token)) {
      let hotkey = "";
      if (!disableKeyboardShortcuts) {
        hotkey = keyboardShortcuts[action.name];
        if (hotkey != "") {
          if (forMenu) {
            hotkey = capitalizeShortcut(hotkey);
          }
          else {
            hotkey = "Shortcut: <b>" + capitalizeShortcut(hotkey) + "</b>";
          }
        }
      }
      if (!disableGamepad) {
        const button = getGamepadButtonName(gamepadShortcuts[action.name]);
        if (button != "") {
          if (hotkey != "") {
            hotkey += ", ";
          }
          if (forMenu && button.length > 2) {
            hotkey += button;
          } else {
            hotkey += "Gamepad: <b>" + button + "</b>";
          }
        }
      }
      if (hotkey == "") {
        return "";
      }
      tooltip = tooltip.replace(token, hotkey);
    }
  }
  return tooltip;
}

function updateButtonTooltips() {
  for (const tip of shortcutTooltips) {
    if (tip.tooltip2) {
      let tooltip = tip.tooltip;
      if (tip.id == '#reloadGcodeBtn' && loadedFileName) {
        tooltip = "Reload " + loadedFileName;
      }
      let tooltip2 = replaceHotkeyTokens(tip.tooltip2, false);
      let tippyTip = "";
      if (tooltip2) {
        if (tooltip) {
          tippyTip = tooltip + "<br>" + tooltip2;
        } else {
          tippyTip = tooltip2;
        }
      } else if (tooltip) {
        tippyTip = tooltip;
      }
      setTooltip(tip.id, tippyTip);
    } else if (tip.menu) {
      let menu = replaceHotkeyTokens(tip.menu, true);
      $(tip.id).html(menu);
    }
  }
}

function jogKeyDown(name) {
  if (laststatus && laststatus.comms.connectionStatus == 2) {
    if (dlgContext.probe) {
      $('#probe' + name).mousedown();
    } else {
      $('#' + name).mousedown();
    }
  }
}

function jogKeyUp(name) {
  if (laststatus && laststatus.comms.connectionStatus == 2) {
    if (dlgContext.probe) {
      $('#probe' + name).mouseup();
    } else {
      $('#' + name).mouseup();
    }
  }
}

function jogStepSize(dir) {
  $('#jogTypeContinuous').prop('checked', false);
  continuousJogMode = false;
  $('.distbtn').show();
  changeStepSize(dir);
}

function advanceProbeSequence() {
  if (laststatus && laststatus.comms.connectionStatus == 2) {
    if (!Metro.dialog.isOpen("#xyzProbeWindow")) {
      openProbeDialog();
    } else if (!$('#confirmNewProbeBtn').hasClass('disabled')) {
      $('#confirmNewProbeBtn').click();
    } else if (!$('#runNewProbeBtn').hasClass('disabled')) {
      $('#runNewProbeBtn').click();
    }
  }
}

function activateAnalogJog() {
  if (gamepadId !== null && laststatus && laststatus.comms.connectionStatus == 2) {
    const gamepad = navigator.getGamepads()[gamepadId];
    if (gamepad) {
      gamepad.vibrationActuator.playEffect("dual-rumble", {startDelay: 0, duration: 75, strongMagnitude: 0, weakMagnitude: 0.75});
      analogJogActiveStart = new Date().getTime();
    }
  }
}

function addDlgContext(context) {
  dlgContext[context] = true;
}

function removeDlgContext(context) {
  dlgContext[context] = false;
}

function findInputAction(name) {
  for (const action of inputActions) {
    if (action.name == name) {
      return action;
    }
  }
  return null;
}

function shortcutsReference() {
  let shortcutsTable = `
<table id="shortcutsTable">
  <thead>
    <tr>
      <th>Action</th>
      <th>Shortcut</th>`;
  if (!disableGamepad) {
    shortcutsTable += `<th>Button</th>`;
  }
  shortcutsTable += `
    </tr>
  </thead>
  <tbody>
  <tr>
`;

  let rowCount = 0;
  for (const action of inputActions) {
    if (action.name == "combo") continue;
    let kbd = "";
    let gamepad = "";
    if (!disableKeyboardShortcuts && keyboardShortcuts[action.name]) {
      kbd = capitalizeShortcut(keyboardShortcuts[action.name]);
    }
    if (!disableGamepad && gamepadShortcuts[action.name]) {
      gamepad = getGamepadButtonName(gamepadShortcuts[action.name]);
      if (gamepadShortcutsHold[action.name]) {
        gamepad += " (Hold)";
      }
    }
    if (kbd || gamepad) {
      shortcutsTable += `
      <tr>
        <td>` + action.friendlyName + `</td>
        <td>` + escapeHTML(kbd) + `</td>`;
      if (!disableGamepad) {
        shortcutsTable += `<td>` + escapeHTML(gamepad) + `</td>`;
      }
      shortcutsTable += `</tr>`;
      rowCount++;
    }
  }

  for (const macro of buttonsarray) {
    if (macro.shortcut) {
      let kbd = "";
      let gamepad = "";
      if (macro.shortcut.startsWith("button ") || macro.shortcut.startsWith("*button ")) {
        if (!disableGamepad) {
          gamepad = getGamepadButtonName(macro.shortcut);
          if (macro.hold) {
            gamepad += " (Hold)";
          }
        }
      } else {
        kbd = capitalizeShortcut(macro.shortcut);
      }
      if (kbd || gamepad) {
        shortcutsTable += `<tr>
          <td>Macro: ` + escapeHTML(macro.title) + `</td>
          <td>` + escapeHTML(kbd) + `</td>`;
        if (!disableGamepad) {
          shortcutsTable += `<td>` + escapeHTML(gamepad) + `</td>`;
        }
        shortcutsTable += `</tr>`;
        rowCount++;
      }
    }
  }

  if (disableGamepad) {
    shortcutsTable += `
<tr><td>Actviate Console</td><td>F6</td></tr>
<tr><td>Help &amp; Troubleshooting</td><td>F1</td></tr>
`
  } else {
    shortcutsTable += `
<tr><td>Activiate Console</td><td>F6</td><td></td></tr>
<tr><td>Help &amp; Troubleshooting</td><td>F1</td><td></td></tr>
`
  }
  rowCount += 2;

  shortcutsTable += `
  </tbody>
</table>`;

  let content = "";
  if (disableKeyboardShortcuts) {
    content += `<div class="ml-1 mb-1"><small><b>Note:</b> The keyboard shortcuts are currently disabled from the settings.</small></div>`;
  }
  if (disableGamepad) {
    content += `<div class="ml-1 mb-1"><small><b>Note:</b> The gamepad is currently disabled from the settings.</small></div>`;
  }

  content += `
<div style="overflow-y:auto; max-height:400px;">
` + shortcutsTable + `
</div>
`;

  Metro.dialog.create({
    clsDialog: 'dark',
    title: "Groove Controls",
    content: content,
    width: 650,
    onClose: function () {
      $('.print-document').remove();
    },
    actions: [{
        caption: "Save To PDF",
        cls: "info",
        onclick: function () {
          socket.emit('savePdf');
        }
      },
      {
        caption: "OK",
        cls: "js-dialog-close success",
        onclick: function () {}
      },
    ],
  });

  let printContent = `
<div class="print-document">
  <h3 style="margin-top:0px;">Groove Controls</h3>
  <div style="column-count:2; column-gap:28px; column-fill:` + (rowCount > 20 ? "balance" : "auto") + `; width:100%; font-size:12px;">
    ` + shortcutsTable + `
  </div>
</div>`;

  $('body').append(printContent);
}

function actionsDocReady() {
  initKeyboardActions();
  initGamepadActions();

  if (!isJogWidget) {
    updateButtonTooltips();
  }
}
