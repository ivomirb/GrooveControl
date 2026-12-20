"use strict";

var continuousJogMode = false;
var continuousJogRunning = false;
var jogPointerId = undefined;
var jogButtonCapture = undefined;
var safeToUpdateSliders = true;
var jogRate = {x: 4000, y: 4000, z: 2000, a: 2000};
var showMCS = false;
var xJogDisabled = false;
var yJogDisabled = false;
var zJogDisabled = false;

const jogDistArray = [ // must have 4 items
  {mm: 0.1, mmStr: '0.1mm', in: 0.0254, inStr: '0.001"', button: '#dist01', label: '#dist01label'},
  {mm: 1, mmStr: '1mm', in: 0.254, inStr: '0.01"', button: '#dist1', label: '#dist1label'},
  {mm: 10, mmStr: '10mm', in: 2.54, inStr: '0.1"', button: '#dist10', label: '#dist10label'},
  {mm: 100, mmStr: '100mm', in: 25.4, inStr: '1"', button: '#dist100', label: '#dist100label'},
];

var jogDistIndex = 2; // initial selection
var jogdistXYZ = 10;
var jogdistA = 10;
var unit = "mm";
var jogWatchdogLoop = undefined;

function jogOverride(newVal, temp) {
  if (laststatus.comms.connectionStatus > 0) {
    jogRate.x = 4000;
    jogRate.y = 4000;
    jogRate.z = 2000;
    jogRate.a = 3600;

    if (grblParams.$110 != undefined) {
      jogRate.x = Math.round(grblParams.$110 * (newVal / 100));
    }
    if (grblParams.$111 != undefined) {
      jogRate.y = Math.round(grblParams.$111 * (newVal / 100));
    }
    if (grblParams.$112 != undefined) {
      jogRate.z = Math.round(grblParams.$112 * (newVal / 100));
    }
    if (grblParams.$113 != undefined) {
      jogRate.a = Math.round(grblParams.$113 * (newVal / 100));
    }
  }

  if (!temp) {
    setSettingNumber('jogOverride', newVal);
    if ($('#jro').data('slider').val() != newVal) {
      $('#jro').data('slider').val(newVal);
    }
  }
}

function resetJogOverride() {
  jogOverride(getSettingNumber('jogOverride', 100, 1, 100));
}

function evaluateXJogDisable() {
  const fakeX = laststatus.comms.connectionStatus >= 2 && laststatus.misc.rotaryAxis == 'x';
  if (xJogDisabled != fakeX) {
    xJogDisabled = fakeX;
    addRemoveClass('.xjogbtn', 'fg-red', !xJogDisabled);
    addRemoveClass('.xjogbtn', 'fg-gray', xJogDisabled);
    enableViaClass('#xPosDroRow', !xJogDisabled);
    addRemoveClass('#probexM, #probexP', 'alert', !xJogDisabled);
    enableViaClass('#probexM, #probexP', !xJogDisabled);
  }
}

function evaluateYJogDisable() {
  const fakeY = laststatus.comms.connectionStatus >= 2 && laststatus.misc.rotaryAxis == 'y';
  if (yJogDisabled != fakeY) {
    yJogDisabled = fakeY;
    addRemoveClass('.yjogbtn', 'fg-green', !yJogDisabled);
    addRemoveClass('.yjogbtn', 'fg-gray', yJogDisabled);
    enableViaClass('#yPosDroRow', !yJogDisabled);
    addRemoveClass('#probeyM, #probeyP', 'success', !yJogDisabled);
    enableViaClass('#probeyM, #probeyP', !yJogDisabled);
  }
}

function evaluateZJogDisable() {
  zJogDisabled = continuousJogMode ? disableZCont : (disableZDist100 && jogDistIndex == 3);
  addRemoveClass('.zjogbtn', 'fg-blue', !zJogDisabled);
  addRemoveClass('.zjogbtn', 'fg-gray', zJogDisabled);
}

function setJogDist(index) {
  for (let i = 0; i < 4; i++) {
    const jogDist = jogDistArray[i];
    const button = $(jogDist.button);
    const label = $(jogDist.label);
    if (i == index) {
     button.addClass('bd-openbuilds');
     label.removeClass('fg-gray').addClass('fg-openbuilds');
    }
    else {
     button.removeClass('bd-openbuilds');
     label.removeClass('fg-openbuilds').addClass('fg-gray');
    }
  }
  jogDistIndex = index;
  jogdistXYZ = unit == "in" ? jogDistArray[index].in : jogDistArray[index].mm;
  evaluateZJogDisable();
}

function setADist(newADist) {
  $('#distAAxislabel').html("A: " + newADist + "&deg;");
  jogdistA = parseFloat(newADist);
}

function jogToggleMode(forceMode) {
  continuousJogMode = forceMode != undefined ? forceMode : !continuousJogMode;
  setSettingBool('continuousJog', continuousJogMode);
  $('#jogTypeContinuous').prop('checked', continuousJogMode);
  $('.distbtn').toggle(!continuousJogMode);
  evaluateZJogDisable();
}

function mmMode() {
  unit = "mm";
  setSettingEnum('unitsMode', unit);
  for (let i = 0; i < 4; i++) {
    const jogDist = jogDistArray[i];
    $(jogDist.label).html(jogDist.mmStr);
  }
  jogdistXYZ = jogDistArray[jogDistIndex].mm;

  updateDro(laststatus);

  if (typeof redrawGrid === "function") { // Check if function exists, because in Mobile view it does not
    redrawGrid(false);
  }
  updateWcsHistory();
}

function inMode() {
  unit = "in";
  setSettingEnum('unitsMode', unit);
  for (let i = 0; i < 4; i++) {
    const jogDist = jogDistArray[i];
    $(jogDist.label).html(jogDist.inStr);
  }
  jogdistXYZ = jogDistArray[jogDistIndex].in;

  updateDro(laststatus);

  if (typeof redrawGrid === "function") { // Check if function exists, because in Mobile view it does not
    redrawGrid(true);
  }
  updateWcsHistory();
}

function toggleWCS() {
  showMCS = !showMCS;
  $('#mcsBtn').html(showMCS ? "MCS" : "WCS");
  $('#Xwork, #Ywork, #Zwork, #Awork').html(showMCS ? "MCS" : "WORK");
  addRemoveClass('#mcsBtn, .dro', 'droMCS', showMCS);
  enableViaClass($('.setzero'), !showMCS);

  updateDro(laststatus);
}

function onDroClick(axis) {
  if (laststatus.comms.connectionStatus != 2) return; // only allow during Idle

  const main = $('#' + axis + 'PosDro');
  const view = $('#' + axis + 'Pos');
  const input = $('#' + axis + 'PosInput');

  view.hide();
  main.addClass('drop-shadow');

  let value = laststatus.machine.position.work[axis];
  if (showMCS) {
    value += laststatus.machine.position.offset[axis];
  }
  if (axis != 'a' && unit == "in") {
    value /= 25.4;
  }
  input.show().focus().val(value.toFixed(3));
  setTooltip('#' + axis + 'PosInput', showMCS ? "<b>Enter</b> to Go" : "<b>Enter</b> to Go, <b>Shift+Enter</b> to Set");
  input[0].select();
  enableTooltip('#xPosDro, #yPosDro, #zPosDro, #aPosDro', false);
}

// Round small negative values to 0 so they don't show up as -0
function prettyCoord(val, dec) {
  val = Number(val);
  if (dec == 2 && val < 0 && val > -0.005) {
    return 0;
  }
  if (dec == 3 && val < 0 && val > -0.0005) {
    return 0;
  }
  return val;
}

function updateDro(status) {
  if (!status || status.comms.connectionStatus < 2) {
    $('#xPos, #yPos, #zPos, #aPos').html('0.00');
    clearTooltip('#xPosDro, #yPosDro, #zPosDro, #aPosDro');
    return;
  }

  let xpos = status.machine.position.work.x;
  let ypos = status.machine.position.work.y;
  let zpos = status.machine.position.work.z;
  let apos = status.machine.position.work.a;
  if (showMCS) {
    xpos += status.machine.position.offset.x;
    ypos += status.machine.position.offset.y;
    zpos += status.machine.position.offset.z;
    apos += status.machine.position.offset.a;
  }

  if (unit == "in") {
    setTooltip('#xPosDro', 'X Machine: ' + ((status.machine.position.work.x + status.machine.position.offset.x) / 25.4).toFixed(3) + unit +
      "<br>X Work: " + (status.machine.position.work.x / 25.4).toFixed(3) + unit);
    setTooltip('#yPosDro', 'Y Machine: ' + ((status.machine.position.work.y + status.machine.position.offset.y) / 25.4).toFixed(3) + unit +
      "<br>Y Work: " + (status.machine.position.work.y / 25.4).toFixed(3) + unit);
    setTooltip('#zPosDro', 'Z Machine: ' + ((status.machine.position.work.z + status.machine.position.offset.z) / 25.4).toFixed(3) + unit +
      "<br>Z Work: " + (status.machine.position.work.z / 25.4).toFixed(3) + unit);

    xpos = prettyCoord(xpos / 25.4, 3).toFixed(3) + unit;
    ypos = prettyCoord(ypos / 25.4, 3).toFixed(3) + unit;
    zpos = prettyCoord(zpos / 25.4, 3).toFixed(3) + unit;
  }
  else {
    setTooltip('#xPosDro', 'X Machine: ' + (status.machine.position.work.x + status.machine.position.offset.x).toFixed(3) + unit +
      "<br>X Work: " + status.machine.position.work.x.toFixed(3) + unit);
    setTooltip('#yPosDro', 'Y Machine: ' + (status.machine.position.work.y + status.machine.position.offset.y).toFixed(3) + unit +
      "<br>Y Work: " + status.machine.position.work.y.toFixed(3) + unit);
    setTooltip('#zPosDro', 'Z Machine: ' + (status.machine.position.work.z + status.machine.position.offset.z).toFixed(3) + unit +
      "<br>Z Work: " + status.machine.position.work.z.toFixed(3) + unit);

    xpos = prettyCoord(xpos, 2).toFixed(2) + unit;
    ypos = prettyCoord(ypos, 2).toFixed(2) + unit;
    zpos = prettyCoord(zpos, 2).toFixed(2) + unit;
  }

  setTooltip('#aPosDro', 'A Machine: ' + (status.machine.position.work.a + status.machine.position.offset.a).toFixed(3) + "\u{00B0}" +
    "<br>A Work: " + status.machine.position.work.a.toFixed(3) + "\u{00B0}");
  apos = prettyCoord(apos, 2).toFixed(2) + "&deg;";

  if ($('#xPos').html() != xpos) {
    $('#xPos').html(xpos);
  }
  if ($('#yPos').html() != ypos) {
    $('#yPos').html(ypos);
  }
  if ($('#zPos').html() != zpos) {
    $('#zPos').html(zpos);
  }
  if ($('#aPos').html() != apos) {
    $('#aPos').html(apos);
  }
}

function onDroKeydown(axis, e) {
  if (e.key === "Enter" || e.key === "NumpadEnter" || e.key == "Escape") {
    if (e.ctrlKey) return; // ignore Ctrl to avoid confusion with Shift
    if (showMCS && e.shiftKey) return; // can't change the origin of MCS

    const view = $('#' + axis + 'Pos');
    const input = $('#' + axis + 'PosInput');

    //Disable textbox to prevent multiple submit
    input.attr('disabled', 'disabled');
    view.show();
    input.hide();
    //Enable the textbox again if needed.
    input.removeAttr('disabled');

    if (e.key == "Escape") return;

    const Axis = axis.toUpperCase();
    let value = parseFloat(input.val());
    if (!showMCS && e.shiftKey) {
      // Modify the origin (always in mm for better precision)
      captureWcsHistory('Before <b>' + Axis + ' input</b>');
      if (axis != 'a' && unit == "in") {
        value *= 25.4;
      }
      sendGcode("G10 G21 P0 L20 " + Axis + value.toFixed(3));
    }
    else {
      const origin = showMCS ? "G53 " : "";

      let feed = jogRate[axis == 'a' ? laststatus.misc.rotaryAxis : axis];
      if (axis == 'z') {
        let wz = unit == "in" ? (value /25.4) : value;
        if (showMCS) {
          wz -= laststatus.machine.position.offset.z;
        }
        if (wz < laststatus.machine.position.work.z) {
          feed = Math.round((feed * jogDownModifier) / 100);
        }
      }
      if (axis != 'a' && unit == "in") {
        sendGcode("$J=" + origin + "G90 G20 " + Axis + value.toFixed(3) + " F" + (feed / 25.4).toFixed(3));
      }
      else {
        sendGcode("$J=" + origin + "G90 G21 " + Axis + value.toFixed(3) + " F" + feed.toFixed(3));
      }
    }
  }
}

function onDroLoseFocus(axis) {
  const main = $('#' + axis + 'PosDro');
  const view = $('#' + axis + 'Pos');
  const input = $('#' + axis + 'PosInput');

  main.removeClass('drop-shadow');
  view.show();
  input.hide();
  enableTooltip('#xPosDro, #yPosDro, #zPosDro, #aPosDro', true);
}

function startJogWatchdog() {
  if (!jogWatchdogLoop) {
    socket.emit('jogWatchdog', {enable: true});
    jogWatchdogLoop = setInterval(() => { socket.emit('jogWatchdog', {}); }, 200);
  }
}

function endJogWatchdog() {
  if (jogWatchdogLoop) {
    clearInterval(jogWatchdogLoop);
    jogWatchdogLoop = undefined;
    socket.emit('jogWatchdog', {enable: false});
  }
}

function onJogButtonDown(event, button) {
  event.preventDefault();
  if (event.pointerId != undefined) {
    if (button._tippy) {
      button._tippy.disable();
    }
    try {
      button.setPointerCapture(event.pointerId);
      jogPointerId = event.pointerId;
      jogButtonCapture = button;
    }
    // eslint-disable-next-line no-empty
    catch {}
  }
  return event.which == undefined || event.which == 1; // undefined when triggered from a shortcut
}

function onJogButtonUp(event) {
  event.preventDefault();
  cancelJog();
}

function cancelJog() {
  if (continuousJogRunning) {
    endJogWatchdog();
    socket.emit('stop', 'jog');
    continuousJogRunning = false;
  }
  if (jogButtonCapture) {
    try {
      jogButtonCapture.releasePointerCapture(jogPointerId);
    }
    // eslint-disable-next-line no-empty
    catch {}

    if (jogButtonCapture._tippy) {
      jogButtonCapture._tippy.enable();
    }
    jogPointerId = undefined;
    jogButtonCapture = undefined;
  }
}

function onJogAxisMinus(event, button, axis, jogdist, pulloffOverride, ripple, continuousJog) {
  if (!onJogButtonDown(event, button)) {
    return;
  }

  let Axis = axis.toUpperCase();
  let feed = jogRate[axis == 'a' ? laststatus.misc.rotaryAxis : axis];
  if (axis == 'z') {
    feed = Math.round((jogRate.z * jogDownModifier) / 100);
  }
  if (continuousJog) {
    if (!waitingForStatus && (laststatus.comms.runStatus == "Idle" || laststatus.comms.runStatus == "Jog")) {
      const currentPos = parseFloat(laststatus.machine.position.offset[axis]) + parseFloat(laststatus.machine.position.work[axis]);
      let minPos = currentPos - 1000;
      const hasSoftLimits = pulloffOverride != null && (parseInt(grblParams.$20) == 1 || (axis != 'a' && forceSoftLimits));
      if (hasSoftLimits) {
        // Soft Limits is enabled so lets use the minimum machine position
        minPos = computeMachineLimits(pulloffOverride)["min" + Axis];
      }

      if (minPos < currentPos) {
        sendGcode("$J=G53 G90 G21 " + Axis + minPos.toFixed(2) + " F" + feed);
        continuousJogRunning = true;
        waitingForStatus = true;
        rippleEffect($(event.currentTarget), ripple);
        if (isJogWidget) {
          startJogWatchdog();
        }
      }
      else {
        toastJogWillHit(Axis + "-");
      }
    }
    else {
      toastJogNotIdle();
    }
  }
  else {
    sendGcode("$J=G91 G21 " + Axis + (-jogdist) + " F" + feed);
    rippleEffect($(event.currentTarget), ripple);
  }
  $('#runNewProbeBtn').addClass('disabled');
  $('#confirmNewProbeBtn').removeClass('disabled');
}

function onJogAxisPlus(event, button, axis, jogdist, pulloffOverride, ripple, continuousJog) {
  if (!onJogButtonDown(event, button)) {
    return;
  }

  let Axis = axis.toUpperCase();
  let feed = jogRate[axis == 'a' ? laststatus.misc.rotaryAxis : axis];
  if (continuousJog) {
    if (!waitingForStatus && (laststatus.comms.runStatus == "Idle" || laststatus.comms.runStatus == "Jog")) {
      const currentPos = parseFloat(laststatus.machine.position.offset[axis]) + parseFloat(laststatus.machine.position.work[axis]);
      let maxPos = currentPos + 1000;
      const hasSoftLimits = pulloffOverride != null && (parseInt(grblParams.$20) == 1 || (axis != 'a' && forceSoftLimits));
      if (hasSoftLimits) {
        // Soft Limits is enabled so lets use the maximum machine position
        maxPos = computeMachineLimits(pulloffOverride)["max" + Axis];
      }

      if (maxPos > currentPos) {
        sendGcode("$J=G53 G90 G21 " + Axis + maxPos.toFixed(2) + " F" + feed);
        continuousJogRunning = true;
        waitingForStatus = true;
        rippleEffect($(event.currentTarget), ripple);
        if (isJogWidget) {
          startJogWatchdog();
        }
      }
      else {
         toastJogWillHit(Axis + "+");
       }
    }
    else {
      toastJogNotIdle();
    }
  }
  else {
    sendGcode("$J=G91 G21 " + Axis + jogdist + " F" + feed);
    rippleEffect($(event.currentTarget), ripple);
  }
  $('#runNewProbeBtn').addClass('disabled');
  $('#confirmNewProbeBtn').removeClass('disabled');
}

function changeStepSize(dir) {
  $('.distbtn').blur();
  setJogDist(Math.min(Math.max(jogDistIndex + dir, 0), jogDistArray.length - 1));
}

function jog(dir, dist, feed) {
  sendGcode("$J=G91 G21 " + dir + dist.toFixed(3) + " F" + feed);
}

function jogXY(xincrement, yincrement, feed = null) {
  const data = {
    x: xincrement,
    y: yincrement,
    feed: feed
  }
  socket.emit('jogXY', data);
}

function gotozeroWPos() {
  const jogDown = Math.round((jogRate.z * jogDownModifier) / 100);

  sendGcode("$J=G90 G21 Z5 F" + (5 < laststatus.machine.position.work.z ? jogDown : jogRate.z));
  sendGcode("$J=G90 G21 X0 Y0 F" + jogRate.x);
  sendGcode("$J=G90 G21 Z0 F" + jogDown);
}

function home() {
  sendGcode('$H');
}

function gotoPreDefinedPosition(gcode) {
  if (laststatus.machine.has4thAxis) {
    sendGcode(gcode + " G91 X0 Y0 Z0 A0");
  }
  else {
    sendGcode(gcode + " G91 X0 Y0 Z0");
  }
}

function setPreDefinedPosition(gcode) {
  if (rotarySettings.fake) {
    Metro.dialog.create({
      title: "Set Pre-Defined Position " + gcode,
      content: "Setting the pre-defined position is not recommended when a linear axis is configured as rotary.<br><br>Do you want to continue anyway?",
      clsDialog: 'dark',
      actions: [{
          caption: "Yes",
          cls: "js-dialog-close warning",
          onclick: function () {
            sendGcode(gcode);
          }
        },
        {
          caption: "No",
          cls: "js-dialog-close",
          onclick: function() {}
        }],
    });
  }
  else {
    sendGcode(gcode);
  }
}

function smartHome() {
  if (laststatus.machine.modals.homedRecently) {
    Metro.dialog.create({
      title: "Home All",
      content: "The machine was recently homed. Do you want to home again?",
      clsDialog: 'dark',
      actions: [{
          caption: "Proceed",
          cls: "js-dialog-close success",
          onclick: home
        },
        {
          caption: "Cancel",
          cls: "js-dialog-close",
          onclick: function() {}
        }],
    });
  }
  else {
    home();
  }
}

function checkSize() {
  const bbox = gcodeObject.userData.bbox;
  const moves =
    "$J=G90G21X" + (bbox.min.x).toFixed(3) + " Y" + (bbox.min.y).toFixed(3) + " F" + jogRate.x + "\n" +
    "$J=G90G21X" + (bbox.max.x).toFixed(3) + " Y" + (bbox.min.y).toFixed(3) + " F" + jogRate.x + "\n" +
    "$J=G90G21X" + (bbox.max.x).toFixed(3) + " Y" + (bbox.max.y).toFixed(3) + " F" + jogRate.y + "\n" +
    "$J=G90G21X" + (bbox.min.x).toFixed(3) + " Y" + (bbox.max.y).toFixed(3) + " F" + jogRate.x + "\n" +
    "$J=G90G21X" + (bbox.min.x).toFixed(3) + " Y" + (bbox.min.y).toFixed(3) + " F" + jogRate.y + "\n";
  sendGcode(moves);
}

function toastJogWillHit(axis) {
  printLog("<span class='fg-red'>[ jog ] </span><span class='fg-red'>Unable to jog toward " + axis + ", will hit soft-limit</span>")
  Metro.toast.create("Unable to jog toward " + axis + ", will hit soft-limit", null, 1000, "bg-darkRed fg-white")
}

function toastJogNotIdle() {
  printLog("<span class='fg-red'>[ jog ] </span><span class='fg-red'>Please wait for machine to be Idle, before jogging</span>")
  Metro.toast.create("Please wait for machine to be Idle, before jogging. Try again once it is Idle", null, 1000, "bg-darkRed fg-white")
}

function jogDocReady() {
  resetJogOverride();

  continuousJogMode = getSettingBool('continuousJog', false);
  $('#jogTypeContinuous').prop('checked', continuousJogMode);
  $('.distbtn').toggle(!continuousJogMode);

  setJogDist(jogDistIndex);
  if (getSettingEnum('unitsMode', ["mm", "in"]) == "in") {
    inMode();
    $('#inMode').click();
  }
  else {
    mmMode();
    $('#mmMode').click();
  }
  evaluateXJogDisable();
  evaluateYJogDisable();
  evaluateZJogDisable();

  $('#jogTypeContinuous').on('click', function() {
    jogToggleMode($(this).is(':checked'));
    $(this).blur(); // prevent taking focus, otherwise the / shortcut stops working since this is an input field
  });

  $(document).mousedown(function() {
    safeToUpdateSliders = false;
  });

  $(document).mouseup(function() {
    safeToUpdateSliders = true;
    // Added to cancel Jog moves even when user moved the mouse off the button before releasing
    cancelJog();
  });

  $(window).blur(function() {
    // Added to cancel Jog moves even when user switches to another app
    cancelJog();
  });

  $(document).mouseleave(function() {
    safeToUpdateSliders = true;
  });

  $('#dist01').on('click', () => { setJogDist(0); });
  $('#dist1').on('click', () => { setJogDist(1); });
  $('#dist10').on('click', () => { setJogDist(2); });
  $('#dist100').on('click', () => { setJogDist(3); });

  $('#gotozeroWPos').on('click', gotozeroWPos);

  $('#gotoXZero').on('click', function() {
    sendGcode("$J=G90 G21 X0 F" + jogRate.x);
  });
  $('#gotoYZero').on('click', function() {
    sendGcode("$J=G90 G21 Y0 F" + jogRate.y);
  });
  $('#gotoZZero').on('click', function() {
    const jogDown = Math.round((jogRate.z * jogDownModifier) / 100);
    sendGcode("$J=G90 G21 Z0 F" + (0 < laststatus.machine.position.work.z ? jogDown : jogRate.z));
  });
  $('#gotoAZero').on('click', function() {
    let feed = jogRate[laststatus.misc.rotaryAxis];
    sendGcode("$J=G90 G21 A0 F" + feed);
  });

  $('#gotoAMZero').on('click', function() {
    let feed = jogRate[laststatus.misc.rotaryAxis];
    sendGcode("$J=G53 G90 G21 A0 F" + feed);
  });
  $('#gotoXYZero').on('click', function() {
    sendGcode("$J=G90 G21 X0 Y0 F" + jogRate.x);
  });

  $('#gotoXMinMpos').on('click', function() {
    if (grblParams.$22 > 0) {
      const minX = computeMachineLimits().minX;
      sendGcode("$J=G53 G90 G21 X" + minX.toFixed(2) + " F" + jogRate.x);
    }
  });

  $('#gotoXMaxMpos').on('click', function() {
    if (grblParams.$22 > 0) {
      const maxX = computeMachineLimits().maxX;
      sendGcode("$J=G53 G90 G21 X" + maxX.toFixed(2) + " F" + jogRate.x);
    }
  });

  $('#gotoYMinMpos').on('click', function() {
    if (grblParams.$22 > 0) {
      const minY = computeMachineLimits().minY;
      sendGcode("$J=G53 G90 G21 Y" + minY.toFixed(2) + " F" + jogRate.y);
    }
  });

  $('#gotoYMaxMpos').on('click', function() {
    if (grblParams.$22 > 0) {
      const maxY = computeMachineLimits().maxY;
      sendGcode("$J=G53 G90 G21 Y" + maxY.toFixed(2) + " F" + jogRate.y);
    }
  });

  $('#gotoZMinMpos').on('click', function() {
    if (grblParams.$22 > 0) {
      const minZ = computeMachineLimits().minZ;
      let feed = jogRate.z;
      if (minZ < laststatus.machine.position.work.z + laststatus.machine.position.offset.z) {
        feed = Math.round((feed * jogDownModifier) / 100);
      }
      sendGcode("$J=G53 G90 G21 Z" + minZ.toFixed(2) + " F" + feed);
    }
  });

  $('#gotoZMaxMpos').on('click', function() {
    if (grblParams.$22 > 0) {
      const maxZ = computeMachineLimits().maxZ;
      let feed = jogRate.z;
      if (maxZ < laststatus.machine.position.work.z + laststatus.machine.position.offset.z) {
        feed = Math.round((feed * jogDownModifier) / 100);
      }
      sendGcode("$J=G53 G90 G21 Z" + maxZ.toFixed(2) + " F" + feed);
    }
  });

  $('#gotoAMinMpos').on('click', function() {
    if (grblParams.$22 > 0) {
      const minA = computeMachineLimits().minA;
      let feed = jogRate[laststatus.misc.rotaryAxis];
      sendGcode("$J=G53 G90 G21 A" + minA.toFixed(2) + " F" + feed);
    }
  });

  $('#gotoAMaxMpos').on('click', function() {
    if (grblParams.$22 > 0) {
      const maxA = computeMachineLimits().maxA;
      let feed = jogRate[laststatus.misc.rotaryAxis];
      sendGcode("$J=G53 G90 G21 A" + maxA.toFixed(2) + " F" + feed);
    }
  });

  $('#gotozeroZmPosXYwPos').on('click', function() {
    const maxZ = computeMachineLimits().maxZ;
    const jogDown = Math.round((jogRate.z * jogDownModifier) / 100);
    let feedZ = maxZ < laststatus.machine.position.work.z + laststatus.machine.position.offset.z ? jogDown : jogRate.z;
    sendGcode("$J=G53 G90 G21 Z" + maxZ.toFixed(2) + " F" + feedZ);

    sendGcode("$J=X0 Y0 F" + jogRate.x);

    feedZ = laststatus.machine.position.offset.z < maxZ ? jogDown : jogRate.z;
    sendGcode("$J=Z0 F" + feedZ);
  });

  $('#gotozeroMPos').on('click', function() {
    const limits = computeMachineLimits();
    const jogDown = Math.round((jogRate.z * jogDownModifier) / 100);
    let feedZ = jogRate.z;
    if (limits.Z0 < laststatus.machine.position.work.z + laststatus.machine.position.offset.z) {
      feedZ = jogDown;
    }
    if (limits.homingMask && limits.homingMask.z) {
      // Z0 at the bottom - first move XY, then Z
      sendGcode("$J=G53 X" + limits.X0.toFixed(2) + " Y" + limits.Y0.toFixed(2) + " F" + jogRate.x);
      sendGcode("$J=G53 G90 G21 Z" + limits.Z0.toFixed(2) + " F" + feedZ);
    }
    else {
      // Z0 at the top - first move Z, then XY
      sendGcode("$J=G53 G90 G21 Z" + limits.Z0.toFixed(2) + " F" + feedZ);
      sendGcode("$J=G53 X" + limits.X0.toFixed(2) + " Y" + limits.Y0.toFixed(2) + " F" + jogRate.x);
    }
  });

  $('#xM').on('pointerdown', function(event) { if (!xJogDisabled) onJogAxisMinus(event, this, 'x', jogdistXYZ, 1, "#e21b1b", continuousJogMode); });
  $('#probexM').on('pointerdown', function(event) { if (!xJogDisabled) onJogAxisMinus(event, this, 'x', jogdistXYZ, 1, "#e21b1b", true); });

  $('#xP').on('pointerdown', function(event) { if (!xJogDisabled) onJogAxisPlus(event, this, 'x', jogdistXYZ, 1, "#e21b1b", continuousJogMode); });
  $('#probexP').on('pointerdown', function(event) {  if (!xJogDisabled) onJogAxisPlus(event, this, 'x', jogdistXYZ, 1, "#e21b1b", true); });

  $('#yM').on('pointerdown', function(event) { if (!yJogDisabled) onJogAxisMinus(event, this, 'y', jogdistXYZ, 1, "#5de21b", continuousJogMode); });
  $('#probeyM').on('pointerdown', function(event) { if (!yJogDisabled) onJogAxisMinus(event, this, 'y', jogdistXYZ, 1, "#5de21b", true); });

  $('#yP').on('pointerdown', function(event) { if (!yJogDisabled) onJogAxisPlus(event, this, 'y', jogdistXYZ, 1, "#5de21b", continuousJogMode); });
  $('#probeyP').on('pointerdown', function(event) { if (!yJogDisabled) onJogAxisPlus(event, this, 'y', jogdistXYZ, 1, "#5de21b", true); });

  $('#zM').on('pointerdown', function(event) { if (!zJogDisabled) onJogAxisMinus(event, this, 'z', jogdistXYZ, 1, "#1ba1e2", continuousJogMode); });
  $('#probezM').on('pointerdown', function(event) { onJogAxisMinus(event, this, 'z', jogdistXYZ, 1, "#1ba1e2", true); });

  $('#zP').on('pointerdown', function(event) { if (!zJogDisabled)  onJogAxisPlus(event, this, 'z', jogdistXYZ, 1, "#1ba1e2", continuousJogMode); });
  $('#probezP').on('pointerdown', function(event) { onJogAxisPlus(event, this, 'z', jogdistXYZ, 1, "#1ba1e2", true); });

  $('#aM').on('pointerdown', function(event) {
    // A axis has unlimited rotation if $133 == 0, otherwise assume pulloff 0
    const unlimitedA = laststatus.misc.rotaryAxis == 'a' && parseFloat(grblParams.$133) == 0;
    onJogAxisMinus(event, this, 'a', jogdistA, unlimitedA ? null : 0, "#fa6800", continuousJogMode);
  });

  $('#aP').on('pointerdown', function(event) {
    const unlimitedA = laststatus.misc.rotaryAxis == 'a' && parseFloat(grblParams.$133) == 0;
    onJogAxisPlus(event, this, 'a', jogdistA, unlimitedA ? null : 0, "#fa6800", continuousJogMode);
  });

  $('.xM, .xP, .yM, .yP, .zM, .zP, .aM, .aP').on('pointerup lostpointercapture', onJogButtonUp);

  if (isJogWidget) {
    // handling touchstart prevents the context menu click on Android phone
    $('.xM, .xP, .yM, .yP, .zM, .zP, .aM, .aP').on('touchstart', (event) => { event.preventDefault(); });
  }

  $('#homeBtn').on('click', smartHome);

  $('#chkSize').on('click', checkSize);
}
