"use strict";

var MAX_WCS_HISTORY = 5;
var WCS_HISTORY_TIMEOUT = 3000; // WCS changes within that timeout of the last one are ignored
var MIN_SIDEPANEL_WIDTH = 1400; // the window width at which the side panel becomes available

var wcsHistory = {
  G54: [],
  G55: [],
  G56: [],
  G57: [],
  G58: [],
  G59: [],
};

var wcsHistoryEmpty = true;
var lastWcsCapture = {};
var copyWcsOffset = undefined;
var rippleTimeout = undefined;
var pinnedTabName1 = "";
var pinnedTabName2 = "";

function addRemoveClass(element, className, add) {
  if (typeof element == "string") {
    element = $(element);
  }
  if (add) {
    element.addClass(className);
  }
  else {
    element.removeClass(className);
  }
}

function enableViaClass(button, enabled) {
  addRemoveClass(button, 'disabled', !enabled);
}

function rippleEffect(el, color) {
  if (el.css('position') === 'static') {
    el.css('position', 'relative');
  }

  el.css({
    overflow: 'hidden'
  });

  $('.ripple').remove();
  if (rippleTimeout) {
    clearTimeout(rippleTimeout);
  }

  const size = Math.max(el.outerWidth(), el.outerHeight()) + "px";

  // Add the element
  el.prepend(`<span class="ripple"></span>`);
  const ripple = el.children(".ripple");

  // Add the ripples CSS and start the animation
  ripple.css({
    background: color,
    opacity: "30%",
    width: size,
    height: size,
    top: '0px',
    left: '0px'
  }).addClass('rippleEffect');

  rippleTimeout = setTimeout(function() {
    $('.ripple').remove();
    rippleTimeout = undefined;
  }, 400);
}

function manualcontrolPanel() {
  $('#manualControlPanel').show()
  $('#grblPanel').hide()
  $('#troubleshootingPanel').hide()
}

function grblPanel() {
  grblPopulate();
  $('#manualControlPanel').hide()
  $('#grblPanel').show()
  $('#troubleshootingPanel').hide()
}

function troubleshootingPanel() {
  $('#manualControlPanel').hide()
  $('#grblPanel').hide()
  $('#troubleshootingPanel').show()
}

// Toolbar with USB port/connect/disconnect
function setConnectBar(val, status) {
  if (val == 0) { // Not Connected Yet
    $('#connectStatus').html("Port: Not Connected");
    $('#disconnectBtn').hide();
    $('#portUSB').parent().show();
    $('#connectBtn, #scanBtn, #driverBtn').show();
    $('#connectBtn').attr('disabled', $('#portUSB').val() == "");
    $('#portUSB').parent('.select').addClass('success');
    $('#portUSB').parent('.select').removeClass('alert');
    enableViaClass('.macrobtn-grbl,.macrobtn-js', true);
    enableViaClass('.grblCalibrationMenu', false);
    enableViaClass('.xyDisable', true);
    enableViaClass('.xDisable', true);
    enableViaClass('.yDisable', true);

    if (!wcsHistoryEmpty) {
      clearWcsHistory();
    }

  }
  else if (val >= 1 && val <= 5) { // Normal operation
    // 1 - connecting
    // 2 - idle
    // 3 - running
    // 4 - paused
    // 5 - alarm

    $('#connectStatus').html("Port: Connected");
    $('#connectBtn, #scanBtn, #driverBtn').hide();
    $('#portUSB').parent().hide();
    $('#connectBtn').attr('disabled', false);
    $('#disconnectBtn').show();

    // Port Dropdown
    $('#portUSB').parent('.select').removeClass('success')
    $('#portUSB').parent('.select').addClass('alert')
    // Set Port Dropdown to Current Value
    $('#portUSB').val(status.comms.interfaces.activePort);

    enableViaClass('.macrobtn-grbl,.macrobtn-js', val == 2);
    enableViaClass('.grblCalibrationMenu', val == 2 && !xJogDisabled && !yJogDisabled); // enable calibration only during idle
    enableViaClass('.xyDisable', !xJogDisabled && !yJogDisabled);
    enableViaClass('.xDisable', !xJogDisabled);
    enableViaClass('.yDisable', !yJogDisabled);
  }
}

// Toolbar with play/pause/stop
function setControlBar(val, status) {
  const hasJob = (useEditor && editor.session.getLength() > 1) || (!useEditor && currentGcode != "");
  $('#gcodeInfoBtn').attr('disabled', !hasJob);
  $('#gcodeInfoBg').toggle(hasJob);
  if (val == 0) { // Not Connected Yet
    $('#controlBtnGrp').hide();
    $('#grblSettings').hide();
    $('.estop').hide();
    $('#unlockBtn, #unlockBtn2, #unlockBtn3').attr('disabled', true);
    if (commonWidgetState.hasJob) {
      updateWidgetState({hasJob: false});
    }
  }
  else if (val >= 1 && val <= 5) { // Normal operation
    // 1 - connecting
    // 2 - idle
    // 3 - running
    // 4 - paused
    // 5 - alarm

    $('#grblProbeMenu').show().attr('disabled', val != 2 || status.comms.runStatus != "Idle");

    // Determine the correct state for Run/Play/Pause/Stop
    if (hasJob != commonWidgetState.hasJob) {
      updateWidgetState({hasJob: hasJob});
    }
    const activeJob = val == 3 || val == 4;
    const doorOpen = status.machine.inputs.includes('D');

    $('#toolBtn').show().attr('disabled', activeJob);
    $('#toolBtn2Div').toggle(!activeJob);
    $('#toolBtn3Div').toggle(activeJob);
    $('#toolBtn3').attr('disabled', val != 4 || status.machine.overrides.realSpindle == 0);

    // Hide the Run button if running or paused. Enable if the door is closed and there is a job to run
    $('#runBtnDiv').toggle(val != 3 && val != 4);
    $('#runBtn').attr('disabled', doorOpen || !hasJob || jobStarting || val == 5);

    // Show the Resume button only if paused. Enable if the door is closed
    $('#resumeBtnDiv').toggle(val == 4);
    $('#resumeBtn').attr('disabled', doorOpen);

    // Show the Pause button only if running. Disable if the job uses $J commands, as they can't be paused
    $('#pauseBtnDiv').toggle(val == 3);
    $('#pauseBtn').attr('disabled', status.misc.jobStatus == 2);

    $('#unlockBtn, #unlockBtn2, #unlockBtn3').attr('disabled', val != 5);

    // Enable the Stop button if running or paused
    $('#stopBtn').show().attr('disabled', !activeJob);

    $('#chkSize').show().attr('disabled', val != 2 || !gcodeObject || xJogDisabled || yJogDisabled || status.comms.runStatus != "Idle");

    // Disable the Home button during a job or if the homing feature is disabled
    $('#homeBtn').attr('disabled', activeJob || grblParams.$22 == 0 || status.comms.runStatus != "Idle");

    $('#controlBtnGrp').show();
    $('.estop').show();
  }
}

// Wrapper for Metro.dialog.create that adds a secondary overlay to cover the dialogs below
function metroTopDialog(options) {
  const oldOnOpen = options.onOpen;
  const oldOnClose = options.onClose;
  options.clsDialog = options.clsDialog ? options.clsDialog + " dialog-secondary" : "dialog-secondary";
  options.leaveOverlayOnClose = true;
  options.overlay = false;
  options.onOpen = function(dlg) {
    dlg.before("<div class='overlay-secondary'></div>");
    if (oldOnOpen) oldOnOpen(dlg);
  },
  options.onClose = function(dlg) {
    dlg.prev('.overlay-secondary').remove();
    if (oldOnClose) oldOnClose(dlg);
  };

  return Metro.dialog.create(options);
}

function updateWcsHistory(wcs) {
  if (isJogWidget) return;

  $('#wcsHistory').nextAll().remove();

  wcs = wcs || laststatus.machine.modals.coordinatesys;
  const has4thAxis = !disable4thAxis && (laststatus.machine.has4thAxis || rotarySettings.fake);
  const history = wcsHistory[wcs];

  let elements = ``;
  if (history == undefined || history.length == 0) {
    elements = `<li class="disabled">` + wcs + ` history will show here</li>`;
  }
  else {
    for (let i = 0; i < history.length; i++) {
      let tooltip;
      if (unit == "in") {
        tooltip = "ORIGIN:  X = " + (history[i].x / 25.4).toFixed(3) + "in   Y = " + (history[i].y / 25.4).toFixed(3) + "in   Z = " + (history[i].z / 25.4).toFixed(3) + "in";
      }
      else {
        tooltip = "ORIGIN:  X = " + history[i].x.toFixed(2) + "mm   Y = " + history[i].y.toFixed(2) + "mm   Z = " + history[i].z.toFixed(2) + "mm";
      }

      if (has4thAxis)
        tooltip += "   A = " + history[i].a.toFixed(3) + '\u00b0';

      if (history[i].tooltip)
        tooltip += "\n" + history[i].tooltip;

      elements += `<li data-tippy-placement="right" data-tippy-content="` + tooltip +`"><a href="#" onclick="gotoHistory(` + i + 
        `)"><span class="far fa-bookmark fg-darkGray icon"></span> ` + history[i].name + `</a></li>\n`;
    }
  }
  $('#wcsHistory').after(elements);
}

function captureWcsHistory(name, tooltip, isRunJob) {
  if (isJogWidget) {
    socket.emit('captureWcsHistory', {
      position: {
        x: laststatus.machine.position.offset.x,
        y: laststatus.machine.position.offset.y,
        z: laststatus.machine.position.offset.z,
        a: laststatus.machine.position.offset.a,
      },
      wcs: laststatus.machine.modals.coordinatesys,
      name: name,
      tooltip: tooltip,
      isRunJob: isRunJob});
  }
  else {
    captureWcsHistoryInternal(laststatus.machine.position.offset, laststatus.machine.modals.coordinatesys, name, tooltip, isRunJob);
  }
}

function captureWcsHistoryInternal(position, wcs, name, tooltip, isRunJob) {

  const has4thAxis = !disable4thAxis && (laststatus.machine.has4thAxis || rotarySettings.fake);
  const history = wcsHistory[wcs];

  if (!isRunJob && lastWcsCapture.wcs == wcs && Date.now() < lastWcsCapture.time + WCS_HISTORY_TIMEOUT)
    return; // ignore updates to the same WCS that are within the timeout, as they are likely related to the same user intent

  if (history.length > 0 && history[0].isRedo) {
    history.splice(0, 1);
  }

  let newItem = {
    x: position.x,
    y: position.y,
    z: position.z,
    a: position.a,
    name: isRunJob ? "Origin of latest <b>Job at " + (new Date()).toLocaleTimeString() + "</b>" : name,
    tooltip: tooltip,
    isRunJob: isRunJob,
    isLastJob: isRunJob == true,
  };

  let index = undefined;
  for (let i = 0; i < history.length; i++) {
    if (Math.abs(history[i].x - newItem.x) < 0.001 && Math.abs(history[i].y - newItem.y) < 0.001
      && Math.abs(history[i].z - newItem.z) < 0.001 && (!has4thAxis || Math.abs(history[i].a - newItem.a) < 0.001)) {
      // found matching offset
      index = i;
      break;
    }
  }

  if (index != undefined) {
    // found an existing item with the same coordinates: update it and bring it to the top
    if (!isRunJob && history[index].isRunJob) {
      newItem = history[index]; // keep the original if it is a job item
    }
    history.splice(index, 1);
  }
  else {
    if (history.length >= MAX_WCS_HISTORY) {
      // drop the last item, or the one before if the last is isLastJob
      if (history[history.length - 1].isLastJob)
        history.splice(history.length - 2, 1);
      else
        history.splice(history.length - 1, 1);
    }
    if (isRunJob) {
      for (let i = 0; i < history.length; i++) {
        if (history[i].isLastJob) {
          history[i].name = history[i].name.replace(" latest", "");
          history[i].isLastJob = false;
        }
      }
    }
  }
  history.unshift(newItem);
  if (wcs == laststatus.machine.modals.coordinatesys) {
    updateWcsHistory(wcs);
  }
  lastWcsCapture = {wcs: wcs, time: Date.now()};
}

function gotoHistory(index) {
  const wcs = laststatus.machine.modals.coordinatesys;
  const has4thAxis = !disable4thAxis && (laststatus.machine.has4thAxis || rotarySettings.fake);
  const history = wcsHistory[wcs];

  if (index >= 0 && index < history.length) {
    let gcode = "G10 G90 G21 L2 P0 X" + history[index].x.toFixed(3) + " Y" + history[index].y.toFixed(3) + " Z" +  + history[index].z.toFixed(3);
    if (has4thAxis) {
      gcode += " A" + history[index].a.toFixed(3);
    }

    if (history[index].isRedo)
    {
      history.splice(index, 1);
    }
    else {
      if (history[0].isRedo)
      {
        history.splice(0, 1);
      }
      const newItem = {
        x: laststatus.machine.position.offset.x,
        y: laststatus.machine.position.offset.y,
        z: laststatus.machine.position.offset.z,
        a: laststatus.machine.position.offset.a,
        name: "&lt;Restore latest&gt;",
        tooltip: "Restore the offset before the history was rolled back",
        isRedo: true,
      };
      history.unshift(newItem);
    }
    updateWcsHistory(wcs);
    lastWcsCapture = {};
    sendGcode(gcode);
  }

  wcsHistoryEmpty = false;
}

function clearWcsHistory() {
  wcsHistory.G54.length = 0;
  wcsHistory.G55.length = 0;
  wcsHistory.G56.length = 0;
  wcsHistory.G57.length = 0;
  wcsHistory.G58.length = 0;
  wcsHistory.G59.length = 0;
  updateWcsHistory();
  wcsHistoryEmpty = true;
}

function onCopyWcsData(data) {
  if (copyWcsOffset && data.response.startsWith("[" + copyWcsOffset.wcs + ":")) {
    const end = data.response.indexOf(']');
    const offsets = data.response.slice(5, end).split(',', 4).map((x) => parseFloat(x));
    copyWcsOffset.offsets = offsets;
    socket.off('data', onCopyWcsData);

    const delay = copyWcsOffset.start + 1000 - Date.now(); // at least 1 second delay to reduce flickering
    copyWcsOffset.timeout = setTimeout(function () {
      $('#copyWcsBanner').html("Select which axes to copy from " + copyWcsOffset.wcs);
      $('.copyWcsApply').removeClass('disabled');
      const scale = unit == "in" ? 1 / 25.4 : 1;
      $('#copyWcsXOffset').html("Current offset: " + (laststatus.machine.position.offset.x * scale).toFixed(3) + ", New offset: " + (offsets[0] * scale).toFixed(3));
      $('#copyWcsYOffset').html("Current offset: " + (laststatus.machine.position.offset.y * scale).toFixed(3) + ", New offset: " + (offsets[1] * scale).toFixed(3));
      $('#copyWcsZOffset').html("Current offset: " + (laststatus.machine.position.offset.z * scale).toFixed(3) + ", New offset: " + (offsets[2] * scale).toFixed(3));
      $('#copyWcsAOffset').html("Current offset: " + (laststatus.machine.position.offset.a * scale).toFixed(3) + ", New offset: " + (offsets[3] * scale).toFixed(3));
    }, Math.max(delay, 0));
  }
}

function copyWcsFrom(wcs) {
  copyWcsOffset = {wcs: wcs, start: Date.now()};
  socket.on('data', onCopyWcsData);
  sendGcode('$#');

  const template = `
<div id="copyWcsDlg">
  <style>
    #copyWcsDlg .checkbox .caption {
      font-weight: 900;
      font-size: 1rem;
    }
  </style>
  <span id="copyWcsBanner">Fetching offsets...</span>

  <div id="copyWcsX" class="row ml-3" style="align-items:center;">
    <input class="fg-red" type="checkbox" data-role="checkbox" data-style="2" data-caption="X" id="copyWcsXCheck" checked/>
    <span class="ml-2" id="copyWcsXOffset"></span>
  </div>

  <div id="copyWcsY" class="row ml-3" style="align-items:center;">
    <input class="fg-green" type="checkbox" data-role="checkbox" data-style="2" data-caption="Y" id="copyWcsYCheck" checked/>
    <span class="ml-2" id="copyWcsYOffset"></span>
  </div>

  <div id="copyWcsZ" class="row ml-3" style="align-items:center;">
    <input class="fg-blue" type="checkbox" data-role="checkbox" data-style="2" data-caption="Z" id="copyWcsZCheck" checked/>
    <span class="ml-2" id="copyWcsZOffset"></span>
  </div>

  <div id="copyWcsA" class="row ml-3" style="align-items:center;">
    <input class="fg-orange" type="checkbox" data-role="checkbox" data-style="2" data-caption="A" id="copyWcsACheck" checked/>
    <span class="ml-2" id="copyWcsAOffset"></span>
  </div>

</div>
`;

  const has4thAxis = !disable4thAxis && (laststatus.machine.has4thAxis || rotarySettings.fake);

  Metro.dialog.create({
    clsDialog: 'dark',
    title: "Copy offsets from " + wcs,
    content: template,
    onClose: function () {
      socket.off('data', onCopyWcsData);
      if (copyWcsOffset.timeout != undefined) {
        clearTimeout(copyWcsOffset.timeout);
      }
      copyWcsOffset = undefined;
    },
    actions: [{
      caption: "Apply",
      cls: "js-dialog-close success copyWcsApply disabled",
      onclick: function() {
        let gcode = "";
        if (laststatus.misc.rotaryAxis != 'x' && $('#copyWcsXCheck').prop('checked')) {
          gcode += " X" + copyWcsOffset.offsets[0].toFixed(3);
        }
        if (laststatus.misc.rotaryAxis != 'y' && $('#copyWcsYCheck').prop('checked')) {
          gcode += " Y" + copyWcsOffset.offsets[1].toFixed(3);
        }
        if ($('#copyWcsZCheck').prop('checked')) {
          gcode += " Z" + copyWcsOffset.offsets[2].toFixed(3);
        }
        if (has4thAxis && $('#copyWcsACheck').prop('checked')) {
          gcode += " A" + copyWcsOffset.offsets[3].toFixed(3);
        }

        if (gcode.length > 0) {
          captureWcsHistory('Before <b>Copy from ' + wcs + '</b>');
          gcode = "G10 G90 G21 L2 P0" + gcode;
          sendGcode(gcode);
        }
      }
    },
    {
      caption: "Cancel",
      cls: "js-dialog-close",
      onclick: function() {
      }
    }]
  });

  $('#copyWcsA').toggle(has4thAxis);
  enableViaClass('#copyWcsX', laststatus.misc.rotaryAxis != 'x');
  $('#copyWcsXCheck').prop('checked', laststatus.misc.rotaryAxis != 'x');
  enableViaClass('#copyWcsY', laststatus.misc.rotaryAxis != 'y');
  $('#copyWcsYCheck').prop('checked', laststatus.misc.rotaryAxis != 'y');

  const scale = unit == "in" ? 1 / 25.4 : 1;
  $('#copyWcsXOffset').html("Current offset: " + (laststatus.machine.position.offset.x * scale).toFixed(3) + ", New offset: ---");
  $('#copyWcsYOffset').html("Current offset: " + (laststatus.machine.position.offset.y * scale).toFixed(3) + ", New offset: ---");
  $('#copyWcsZOffset').html("Current offset: " + (laststatus.machine.position.offset.z * scale).toFixed(3) + ", New offset: ---");
  $('#copyWcsAOffset').html("Current offset: " + (laststatus.machine.position.offset.a * scale).toFixed(3) + ", New offset: ---");
}

function deleteContentTab(tabName) {
  // only called on startup
  const tab = $('#' + tabName);
  tab.parent().remove();
}

function activateContentTab(tabName) {
  if (tabName != pinnedTabName1 && tabName != pinnedTabName2) {
    const tab = $('#' + tabName);
    tab.click();
  }
}

function pinTabInternal(tabName) {
  if (tabName == pinnedTabName1 || tabName == pinnedTabName2) {
    return;
  }

  const tab = $('#' + tabName);
  const contentId = tab.attr('href');
  const content = $(contentId);
  tab.hide();
  tab.parent().addClass('pinned');

  if (pinnedTabName1 != "" && pinnedTabName2 != "") {
    unpinTabInternal(pinnedTabName2);
  }
  else if (tab.parent().hasClass("active")) {
    // find another unpinned tab to activate on the left side
    tab.parent().parent().children(':not(.pinned)').first().children('a').click();
  }

  if (pinnedTabName1 == "") {
    // pin to top slot
    $('#sidePanelTab1').parent().show();
    $('#sidePanelTab1').children('span').hide();
    $('#sidePanelTab1').children('#' + tabName + '1').show();
    $('#sidePanel1').append(content);
    $('#sidePanel1').show();
    $('#sidePanel').show();
    pinnedTabName1 = tabName;
    $('#manualControlPanel > .gutter').show();
  }
  else {
    // pin to bottom slot
    $('#sidePanelTab2').parent().show();
    $('#sidePanelTab2').children('span').hide();
    $('#sidePanelTab2').children('#' + tabName + '2').show();
    $('#sidePanel2').append(content);
    $('#sidePanel2').show();
    $('#sidePanel > .gutter').show();
    pinnedTabName2 = tabName;
  }
}

function unpinTabInternal(tabName) {
  if (tabName != pinnedTabName1 && tabName != pinnedTabName2) {
    return;
  }
  // return to the left side and activate
  const tab = $('#' + tabName);
  const contentId = tab.attr('href');
  const content = $(contentId);
  $('#mainTabHolder').append(content);
  tab.show().click();
  tab.parent().removeClass('pinned');

  if (tabName == pinnedTabName2) {
    // unpin bottom slot
    $('#sidePanelTab2').parent().hide();
    $('#sidePanelTab2').children('span').hide();
    pinnedTabName2 = "";
  }
  else if (pinnedTabName2 != "") {
    // unpin top slot, replace with bottom slot
    const tab2 = $('#' + pinnedTabName2);
    const contentId2 = tab2.attr('href');
    const content2 = $(contentId2);
    $('#sidePanel1').append(content2);
    $('#sidePanelTab1').children('span').hide();
    $('#sidePanelTab1').children('#' + pinnedTabName2 + '1').show();
    $('#sidePanelTab2').parent().hide();
    $('#sidePanelTab2').children('span').hide();
    pinnedTabName1 = pinnedTabName2;
    pinnedTabName2 = "";
  }
  else {
    // unpin top slot, there is no bottom slot
    $('#sidePanelTab1').parent().hide();
    $('#sidePanelTab1').children('span').hide();
    $('#sidePanel').hide();
    $('#manualControlPanel > .gutter').hide();
    pinnedTabName1 = "";
  }

  $('#sidePanel2').hide();
  $('#sidePanel > .gutter').hide();
}

function pinTab(event, tabName) {
  event.stopPropagation();
  pinTabInternal(tabName);
  setSettingString('pinnedTab1', pinnedTabName1);
  setSettingString('pinnedTab2', pinnedTabName2);
}

function unpinTab(event, tabName) {
  event.stopPropagation();
  unpinTabInternal(tabName);
  setSettingString('pinnedTab1', pinnedTabName1);
  setSettingString('pinnedTab2', pinnedTabName2);
}

function onWindowResize() {
  const width = window.innerWidth;
  if (width >= MIN_SIDEPANEL_WIDTH) {
    $('.pinbutton').show();
    const tabName1 = getSettingString('pinnedTab1', "");
    const tabName2 = getSettingString('pinnedTab2', "");
    if (tabName1 != "") {
      pinTabInternal(tabName1);
      if (tabName2 != "") {
        pinTabInternal(tabName2);
      }
    }
  }
  else {
    if (pinnedTabName2 != "") {
      unpinTabInternal(pinnedTabName2);
    }
    if (pinnedTabName1 != "") {
      unpinTabInternal(pinnedTabName1);
    }
    $('.pinbutton').hide();
    $('#sidePanel').hide();
    $('#manualControlPanel > .gutter').hide();
  }
}

function initTippy() {
  const tippyArrow = '<svg width="16" height="6" viewBox="0 0 16 6"><path d="M3 6L8 0L13 6H3Z"/></svg>';
  tippy.setDefaultProps({
    allowHTML: true,
    placement: 'bottom-start',
    maxWidth: 800,
    trigger: 'mouseenter',
    delay: [600, 0],
    arrow: tippyArrow + tippyArrow,
    onShow(tip) {
      clearTimeout(tip.autoHide);
      const delay = tip.reference.getAttribute('data-auto-hide') || 5000;
      tip.autoHide = setTimeout(() => {tip.hide();}, delay);
    },
    onHide(tip) {
      clearTimeout(tip.autoHide);
      tip.autoHide = undefined;
    },
  });
  tippy('[data-tippy-content]');
  tippy.delegate(document.body, {
    target: '[data-tippy-content]',
  });
}

function clearTooltip(selector) {
  for (const element of document.querySelectorAll(selector)) {
    if (element._tippy) {
      element._tippy.destroy();
    }
  }
}

function setTooltip(selector, tip) {
  if (!tip) {
    clearTooltip(selector);
    return;
  }
  for (const element of document.querySelectorAll(selector)) {
    if (element._tippy) {
      element._tippy.setContent(tip);
    }
    else {
      tippy(element, {content: tip});
    }
  }
}

function enableTooltip(selector, enable) {
  for (const element of document.querySelectorAll(selector)) {
    if (element._tippy) {
      if (enable) {
        element._tippy.enable();
      }
      else {
        element._tippy.disable();
      }
    }
  }
}

function uiDocReady() {
  $(window).on('resize', onWindowResize);
  if (getSettingString('pinnedTab1', null) == null) { // on first run show the viewer
    setSettingString('pinnedTab1', "gcodeviewertab");
    setSettingString('pinnedTab2', "");
  }

  // ignore the tabs that don't exist
  let tabName1 = getSettingString('pinnedTab1', "");
  let tabName2 = getSettingString('pinnedTab2', "");
  if (tabName1 && $('#' + tabName1).length == 0) {
    tabName1 = "";
  }
  if (tabName2 && $('#' + tabName2).length == 0) {
    tabName2 = "";
  }
  if (tabName1 == "") {
    tabName1 = tabName2;
    tabName2 = "";
  }
  setSettingString('pinnedTab1', tabName1);
  setSettingString('pinnedTab2', tabName2);

  if (tabName1 == "" && tabName2 == "") {
    $('#sidePanel').hide();
    $('#manualControlPanel > .gutter').hide();
  }
  if (tabName2 == "") {
    $('#sidePanel2').hide();
    $('#sidePanel > .gutter').hide();
  }

  if (localStorage.getItem('sidePanelSize')) {
    try {
      let panelSize = JSON.parse(localStorage.getItem('sidePanelSize'));
      if (Array.isArray(panelSize) && typeof panelSize[0] == 'string' && typeof panelSize[1] == 'string' && typeof panelSize[2] == 'string' && typeof panelSize[3] == 'string') {
        $('#jogcontrols').parent().css('flex-basis', panelSize[0]);
        $('#sidePanel').css('flex-basis', panelSize[1]);
        $('#sidePanel1').css('flex-basis', panelSize[2]);
        $('#sidePanel2').css('flex-basis', panelSize[3]);
      }
    }
    // eslint-disable-next-line no-empty
    catch {}
  }

  const observer = new ResizeObserver(() => {
    const panelSize = [
      $('#jogcontrols').parent().css('flex-basis'),
      $('#sidePanel').css('flex-basis'),
      $('#sidePanel1').css('flex-basis'),
      $('#sidePanel2').css('flex-basis')];
    localStorage.setItem('sidePanelSize', JSON.stringify(panelSize));
  });
  observer.observe(document.getElementById('sidePanel'));
  observer.observe(document.getElementById('sidePanel1'));
  onWindowResize();
}
