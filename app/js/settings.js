"use strict";

var disable3Dviewer = false;
var disable3Dskybox = false;
var disableConeInterpolation = false;
var disable3Dgcodepreview = false;
var disable4thAxis = false;
var disableZDist100 = false;
var disableZCont = false;
var jogDownModifier = 100;
var forceSoftLimits = false;
var viewerOrbitButton = "left";

var disabledWarnings = {};

var rotarySettings = {
  enableLimitSwitch: false,
  orientation: 'x',
  fake: false,
  offsetX: 0,
  offsetY: 0,
  offsetZ: 0,
};
var editorFakeRotary;

function disableWarning(warning) {
  disabledWarnings[warning] = true;
  localStorage.setItem('disabledWarnings', JSON.stringify(disabledWarnings));
}

function resetWarnings() {
  disabledWarnings = {};
  localStorage.setItem('disabledWarnings', JSON.stringify(disabledWarnings));
}

function getSettingBool(name, def) {
  const val = localStorage.getItem(name);
  if (val == "true") return true;
  if (val == "false") return false;
  return def;
}

function setSettingBool(name, val) {
  localStorage.setItem(name, val ? "true" : "false");
}

function getSettingString(name, def) {
  const val = localStorage.getItem(name);
  if (typeof val == "string") return val;
  return def;
}

function setSettingString(name, val) {
  localStorage.setItem(name, String(val));
}

function getSettingEnum(name, list) {
  const val = localStorage.getItem(name);
  if (list.includes(val)) return val;
  return list[0];
}

function setSettingEnum(name, val) {
  localStorage.setItem(name, val);
}

function getSettingNumber(name, def, min, max) {
  const val = localStorage.getItem(name);
  if (val != null && val != undefined) {
    const num = parseFloat(val);
    if (!isNaN(num)) {
      if (min != undefined && num < min) return min;
      if (max != undefined && num > max) return max;
      return num;
    }
  }
  return def;
}

function setSettingNumber(name, val) {
  localStorage.setItem(name, String(val));
}

function getSettingObject(name, def) {
  let val = localStorage.getItem(name);
  if (!val) return def;
  try {
    val = JSON.parse(val);
  }
  catch {
    return def;
  }

  if (typeof val == "object") {
    let result = {};
    for (let prop in def) {
      if (typeof(val[prop]) == typeof(def[prop])) {
        result[prop] = val[prop];
      }
      else {
        result[prop] = def[prop];
      }
    }
    return result;
  }
  return def;
}

function setSettingObject(name, val) {
  localStorage.setItem(name, JSON.stringify(val));
}

function updatePinStatus(pin, status, onText, offText) {
  if (status && !pin.hasClass('alert')) {
    pin.removeClass('success').addClass('alert').html(onText);
  }

  if (!status && pin.hasClass('alert')) {
    pin.addClass('success').removeClass('alert').html(offText);
  }
}

function update4thAxisState() {
  const disable = !$('#enable4thAxisCheck').prop('checked');
  $('#settingRotaryFakeX, #settingRotaryFakeY').prop('checked', editorFakeRotary && !disable);
  $('#settingRotaryFakeX, #settingRotaryFakeY').prop('disabled', disable);
}

const appSettingsDlg = `
<nav data-role="ribbonmenu">
<ul class="tabs-holder">
  <li><a id="mainSettingsTab" href="#mainSettings" style="font-size:14px;"><i class="fas fa-sliders-h"></i> Main</a></li>
  <li><a id="keyboardSettingsTab" href="#keyboardSettings" style="font-size:14px;"><i class="fas fa-keyboard"></i> Keyboard</a></li>
  <li><a id="gamepadSettingsTab" href="#gamepadSettings" style="font-size:14px;"><i class="fas fa-gamepad"></i> Gamepad</a></li>
  <li><a id="rotarySettingsTab" href="#rotarySettings" style="font-size:14px;"><i class="fab fa-ubuntu"></i> Rotary</a></li>
<!--  <li><a id="toolchangeSettingsTab" href="#toolchangeSettings" style="font-size:14px;"><i class="fas fa-tools"></i> Toolchange</a></li> -->
</ul>
<div class="content-holder" style="background-color:inherit;">

<div class="section" id="mainSettings" style="height:500px; flex-direction:column; border-bottom: 0px; overflow-y:auto; overflow-x:clip;">
  <div class="row">
    <label class="cell-sm-8 mt-1"><b>User Interface</b></label>
  </div>

  <div class="row ml-3">
    <label class="cell-sm-3" style="padding-left:0px; padding-top:5px;">Color Theme</label>
    <div class="cell-sm-5">
      <select data-role="select" id="selectTheme" data-filter="false" class="compact-options">
      </select>
    </div>
  </div>

  <div class="row ml-3 pt-2">
    <button class="button" data-tippy-content="Resets &quot;Don't show this again&quot; for all warning dialogs" onclick="resetWarnings()">Reset Warnings</button>
  </div>

  <div id="startupSettings">
    <div class="row border-top mt-2 bd-dialog">
      <label class="cell-sm-8 mt-1"><b>Startup</b></label>
    </div>

    <div class="row" style="padding-left:8px;">
      <div class="cell-sm-5">
        <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Check for updates on startup" id="enableUpdatesCheck" />
      </div>
      <div class="cell-sm-5" id="enableAutoStartCell">
        <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Autostart at Login" id="enableAutoStartCheck" />
      </div>
    </div>
    <div class="row" id="trayIconCell" style="padding-left:8px; align-items:center;">
      <div style="margin:0px 12px;">
        <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable Tray Icon" id="enableTrayIconCheck" onclick="updateSettingsState()" />
      </div>
      <div id="selectTrayIconStyleCell" class="ml-2">
        <select data-role="select" id="selectTrayIconStyle" data-filter="false" class="compact-options" style="width:120px;">
          <option value="light" data-template="<div style='display:flex; align-items:baseline; gap:8px;'><img style='position:relative; left:auto; top:4px; width:20px; padding:2px; background-color:#888;' src='./icon_w.png' /> $1</div>"> Light</option>
          <option value="dark"  data-template="<div style='display:flex; align-items:baseline; gap:8px;'><img style='position:relative; left:auto; top:4px; width:20px; padding:2px; background-color:#888;' src='./icon_b.png' /> $1</div>"> Dark</option>
        </select>
      </div>
      <small style="display:none;" id="trayIconNote"><i>The tray icon will be fully removed once the app closes</i></small>
    </div>
  </div>

  <div class="row border-top mt-2 bd-dialog">
    <label class="cell-sm-8 mt-1"><b>Jog Safety</b></label>
  </div>

  <div class="row ml-3">
    <label class="cell-sm-3" style="padding-left:0px; padding-top:5px;">Z down speed
    <span class="far fa-question-circle ml-1 mt-1" data-tippy-content="You can reduce the speed when moving down as a percentage of the current jog speed"></span></label>
    <div class="cell-sm-3">
      <input type="number" style="text-align:right;" data-role="input" data-editable="true" data-clear-button="false" data-append="%" id="jogDownModifier" />
    </div>
  </div>
  <div class="row" style="padding-left:8px;">
    <div class="cell-sm-5">
      <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Disable Z for large steps" id="disableZDist100Check"/>
      <span class="far fa-question-circle mb-1" data-tippy-content="Disable the Z jog buttons when the largest step size is selected"></span>
    </div>
    <div class="cell-sm-5">
      <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Disable continuous Z jog" id="disableZContCheck"/>
      <span class="far fa-question-circle mb-1" data-tippy-content="Disable the Z jog buttons when continuous is selected"></span>
    </div>
  </div>
  <div class="row" style="padding-left:8px;">
    <div class="cell-sm-6">
      <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Emulate XYZ soft limits" id="forceSoftLimitsCheck"/>
      <span class="far fa-question-circle mb-1" data-tippy-content="Continuous jogging on the XYZ axes will be restricted by the machine limits even when the soft limits are disabled.<br>
        Just like the real soft limits, this works correctly only if the machine is homed"></span>
    </div>
  </div>

  <div class="row border-top mt-2 bd-dialog">
    <label class="cell-sm-8 mt-1"><b>Machine Control</b></label>
  </div>

  <div class="row ml-3">
    <label class="cell-sm-3" style="padding-left:0px; padding-top:5px;">Spindle Delay <span class="far fa-question-circle ml-1"
      data-tippy-content="Insert a pause after the spindle starts. Useful primarily for Grbl.<br>
        For GrblHAL use parameter <b>$394</b> instead and for FluidNC use the spinup_ms setting.<br>
        Ignored in Laser mode."></span>
    </label>
    <div class="cell-sm-5">
      <select data-role="select" id="spindleDelay" data-filter="false" class="compact-options">
        <option value="0" selected>No Delay</option>
        <option value="3">Delay 3 sec (G4 P3)</option>
        <option value="5">Delay 5 sec (G4 P5)</option>
        <option value="8">Delay 8 sec (G4 P8)</option>
      </select>
    </div>
  </div>

  <div class="row border-top mt-3 bd-dialog" style="margin-left:-4px; font-weight:700;">
    <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable 3D Viewer" id="enable3DviewerCheck" onclick="updateSettingsState()"/>
    <span class="far fa-question-circle ml-1 mt-2" data-tippy-content="You may try disabling the 3D Viewer for slower computers"></span>
  </div>

  <div class="row">
    <div class="cell-sm-6">
      <div class="row" style="padding-left:20px;">
        <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable Skybox/Fog" id="enable3DskyboxCheck" />
      </div>

      <div class="row" style="padding-left:20px;">
        <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable Position Interpolation" id="enableConeInterpolation" />
        <span class="far fa-question-circle ml-1 mt-2" id="enableConeInterpolationTip" data-tippy-content="Doubles the update frequency of the position marker in the 3D viewer by creating in-between frames.<br>
          The animation is smoother at the expense of some accuracy and a small lag of around 100ms"></span>
      </div>

      <div class="row" style="padding-left:20px;">
        <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable G-code Preview" id="enable3DgcodepreviewCheck" />
      </div>
    </div>
    <div class="cell-sm-6">
      <div class="row" id="viewerOrbitButtonCell" style="margin-left:-20px;">
        <label style="padding-top:5px; padding-right:10px;">Orbit with</label>
        <select data-role="select" id="viewerOrbitButton" data-filter="false" class="compact-options" style="width:200px;">
          <option value="left" selected>Left Mouse Button</option>
          <option value="middle">Middle Mouse Button</option>
        </select>
      </div>
    </div>
  </div>

</div>

<div class="section" id="keyboardSettings" style="height:500px; flex-direction:column; border-bottom: 0px;">
  <span class="border-bottom bd-dialog">
    <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable Keyboard Shortcuts" id="enableKeyboardShortcuts" onclick="showKbdWarning(); updateSettingsState()"/>
  </span>
  <span id="keyboardAssignmentPrompt" style="font-size:14px;">Click below to assign a new Keyboard Shortcut to each action.<br>Ctrl, Alt and Shift can be added to create combinations.</span>
  <div class="p-0 mt-2" style="overflow-y:auto; height:400px;">
    <form id="keyboardAssignmentForm" style="padding:3px 0px;">
    </form>
  </div>
  <div class="mt-1 border-top bd-dialog"></div>
  <span class="fg-red" id="alreadyAssignedWarnKbd" style="display: none; position:absolute; bottom:-18px;"></span>
</div>

<div class="section" id="gamepadSettings" style="height:500px; flex-direction:column; border-bottom: 0px;">
  <span class="border-bottom bd-dialog">
    <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable Gamepad" id="enableGamepad" onclick="showGamepadWarning(); updateSettingsState()"/>
  </span>
  <div style="width:120px; height:100px; position:absolute; top:48px; right:40px;">
    <canvas id="gamepadViewCanvas" width="130" height="110" />
  </div>

  <div class="row mt-1 ml-3 mr-1" id="gamepadSettingsPanel">
    <div>
      <div class="row" style="align-items:center;">
        <label style="margin-top:4px; padding-left:4px; width:160px;">Invert Axis</label>
        <span class="text-small" style="margin-left:12px">X</span>
        <label class="toggle contrast" style="padding-left:4px;">
          <input type="checkbox" id="gamepadInvertX"/><div></div>
        </label>
        <span class="text-small" style="padding-left:28px">Y</span>
        <label class="toggle contrast" style="padding-left:4px;">
          <input type="checkbox" id="gamepadInvertY"/><div></div>
        </label>
        <span class="text-small" style="padding-left:28px">Z</span>
        <label class="toggle contrast" style="padding-left:4px;">
          <input type="checkbox" id="gamepadInvertZ"/><div></div>
        </label>
      </div>
      <div class="row mb-1">
        <label style="margin-top:4px; padding-left:4px; width:160px;">Joystick Deadzone</label>
        <div style="margin-left:10px; width:200px;">
          <input type="number" style="text-align:right;" data-role="input" data-editable="true" data-clear-button="false" data-append="%" id="analogDeadzone" />
        </div>
      </div>
      <div class="row mb-1">
        <label style="margin-top:4px; padding-left:4px; width:160px;">Button Name Set
          <span class="far fa-question-circle ml-1" data-tippy-content="Select the button name set that best fits your controller.<br>
            The choice doesn't change how the gamepad will function, only how the button names are shown in the UI.<br>
            More button sets can be added in future versions as needed."></span>
        </label>
        <div style="margin-left:10px; width:200px;">
          <select data-role="select" id="selectButtonPreset" data-filter="false" data-on-change="onGamepadPresetChange" class="compact-options">
          </select>
        </div>
      </div>
    </div>
  </div>

  <div class="mt-1 border-top bd-dialog"></div>
  <span id="gamepadAssignmentPrompt" style="font-size:14px;">Click below to assign a gamepad button to each action.</span>
  <div class="p-0 mt-2" style="overflow-y:auto; overflow-x:clip; height:430px;">
    <form id="gamepadAssignmentForm" style="padding:2px 0px;">
    </form>
  </div>
  <div class="mt-1 border-top bd-dialog"></div>
  <span class="fg-red" id="alreadyAssignedWarnButton" style="display: none; position:absolute; bottom:-18px;"></span>
</div>

<div class="section" id="rotarySettings" style="height:500px; flex-direction:column; border-bottom: 0px;">
  <div style="display:flex;">
    <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable Rotary Controls" id="enable4thAxisCheck" onclick="update4thAxisState()" />
    <div data-tippy-content="Enable the A axis display and jog buttons.<br>
      This will allow you to control the 4th axis if it exists, or to use the X or Y motor as a rotary axis">
      <span class="far fa-question-circle ml-1 mt-2"></span>
    </div>
  </div>

  <div style="display:flex;">
    <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Enable 4th Axis Limit Switch" id="settingRotaryLimitSwitch" />
    <div data-tippy-content="Enable this if your rotary module is equipped with a limit switch for homing (this is not common, especially on cheaper units).<br>
      This setting will add a new display in the Help &amp; Troubleshooting screen for monitoring the A axis limit switch status.">
      <span id="settingRotaryLimitIcon" class="far fa-question-circle ml-1 mt-2"></span>
    </div>
  </div>

  <div style="display:flex;">
    <label class="cell-sm-4" style="padding:5px 0px 5px 4px !important; max-width:28%;">Rotary Orientation <span class="far fa-question-circle ml-1"
      data-tippy-content="This setting will not alter the G-code. To change the orientation of the G-code, you will have to generate it again in the CAM software with different settings."></span>
    </label>
    <div class="cell-sm-4">
      <select data-role="select" id="settingRotaryAxis" data-filter="false" class="compact-options" data-on-change="updateSettingsState">
        <option value="x">Along the X Axis</option>
        <option value="y">Along the Y Axis</option>
      </select>
    </div>
  </div>

  <div style="display:flex;" class="rotary-y">
    <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Connect Rotary to X Motor" id="settingRotaryFakeX" onclick="onFakeRotaryClick('settingRotaryFakeX')" />
    <span class="far fa-question-circle ml-1 mt-2" data-auto-hide="20000"
      data-tippy-content="If your controller doesn't have a true 4th axis, you may connect the rotary motor to the X port instead.<br>
        This setting will instruct the software to replace the A coordinates in the G-code with X. For example <b>G0 X10 Y20 A180</b> will become <b>G0 Y20 X180</b>
        (the substitution will only work correctly for programs that use millimeter units).<br>
        The X axis interface will be disabled. The A axis interface will control the machine's X axis.<br><br>
        Important precautions before you switch:<br>
      <ul>
        <li>Before changing the wires, align the X axis to the center of the rotary</li>
        <li>It is a good idea to turn off power when changing the wires</li>
        <li>Make sure you change the Grbl settings for the X axis to work with the rotary motor ($101, $111, $121 and $131)</li>
      </ul>">
    </span>
    <a href="#" class="ml-5 mt-1" onclick="socket.emit('openExternalLink', 'fakerotary')"><small><u>Read more about using rotary on a 3-axis machine</u></small></a>
  </div>

  <div style="display:flex;" class="rotary-x">
    <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Connect Rotary to Y Motor" id="settingRotaryFakeY" onclick="onFakeRotaryClick('settingRotaryFakeY')" />
    <span class="far fa-question-circle ml-1 mt-2" data-auto-hide="20000"
      data-tippy-content="If your controller doesn't have a true 4th axis, you may connect the rotary motor to the Y port instead.<br>
        This setting will instruct the software to replace the A coordinates in the G-code with Y. For example <b>G0 X10 Y20 A180</b> will become <b>G0 X10 Y180</b>
        (the substitution will only work correctly for programs that use millimeter units).<br>
        The Y axis interface will be disabled. The A axis interface will control the machine's Y axis.<br><br>
        Important precautions before you switch:<br>
      <ul>
        <li>Before changing the wires, align the Y axis to the center of the rotary</li>
        <li>If you have two Y motors, you should disconnect both</li>
        <li>It is a good idea to turn off power when changing the wires</li>
        <li>Make sure you change the Grbl settings for the Y axis to work with the rotary motor ($102, $112, $122 and $132)</li>
      </ul>">
    </span>
    <a href="#" class="ml-5 mt-1" onclick="socket.emit('openExternalLink', 'fakerotary')"><small><u>Read more about using rotary on a 3-axis machine</u></small></a>
  </div>

  <div class="mt-3 border-top bd-dialog"></div>
  <small class="pt-2">Typically G-code programs that use the rotary assume that the work origin lies on the axis of rotation. If your program requires an offset, enter it here.<br><br>
    The offset will have no effect on the CNC operation. It is only used to draw the correct toolpath in the 3D View.
  </small>

  <div class="row mt-2 rotary-y">
    <div class="cell-sm-3" style="display:flex">
      <label class="rotary-fake" style="padding-top:5px; padding-left:8px;">X Offset</label>
      <div class="ml-2 mt-1" data-tippy-content="Enter the X offset from the rotary center. Use a positive number if X0 is to the right of the center, negative otherwise.<br>
        This is unavailable when the X axis is used to drive the rotary motor">
        <span class="rotary-fake far fa-question-circle"></span>
      </div>
    </div>
    <div class="cell-sm-5 rotary-fake">
      <input type="number" style="text-align:right; padding-right:0px;" data-role="input" step="any" data-editable="true" data-clear-button="true" data-append="mm" id="settingRotaryOffsetX" data-on-clear-click="clearRotaryOffset('X')" />
    </div>
  </div>

  <div class="row mt-2 rotary-x">
    <div class="cell-sm-3" style="display:flex">
      <label class="rotary-fake" style="padding-top:5px; padding-left:8px;">Y Offset</label>
      <div class="ml-2 mt-1" data-tippy-content="Enter the Y offset from the rotary center. Use a positive number if Y0 is behind the center, negative otherwise.<br>
        This is unavailable when the Y axis is used to drive the rotary motor">
        <span class="rotary-fake far fa-question-circle"></span>
      </div>
    </div>
    <div class="cell-sm-5 rotary-fake">
      <input type="number" style="text-align:right; padding-right:0px;" data-role="input" step="any" data-editable="true" data-clear-button="true" data-append="mm" id="settingRotaryOffsetY" data-on-clear-click="clearRotaryOffset('Y')" />
    </div>
  </div>

  <div class="row mt-2">
    <div class="cell-sm-3" style="display:flex">
      <label style="padding-top:5px; padding-left:8px;">Z Offset</label>
      <div class="ml-2 mt-1" data-tippy-content="Enter the Z offset from the rotary center. Use a positive number if Z0 is above the center, negative otherwise">
        <span class="far fa-question-circle"></span>
      </div>
    </div>
    <div class="cell-sm-5">
      <input type="number" style="text-align:right; padding-right:0px;" data-role="input" step="any" data-editable="true" data-clear-button="true" data-append="mm" id="settingRotaryOffsetZ" data-on-clear-click="clearRotaryOffset('Z')" />
    </div>
  </div>

</div>

<!--<div class="section" id="toolchangeSettings" style="height:500px; flex-direction:column; border-bottom:0px;">
</div> -->

</div>
</nav>`;

function clearRotaryOffset(Axis) {
  $('#settingRotaryOffset' + Axis).val(unit == "in" ? "0.000" : "0.00");
}

function onFakeRotaryClick(checkbox) {
  editorFakeRotary = $('#' + checkbox).prop('checked');
  $('#settingRotaryFakeX, #settingRotaryFakeY').prop('checked', editorFakeRotary);
  updateSettingsState();
}

function updateSettingsState() {
  const disable3DviewerNew = !$('#enable3DviewerCheck').prop('checked');
  $('#enable3DskyboxCheck,#enableConeInterpolation,#enable3DgcodepreviewCheck').prop('disabled', disable3DviewerNew);
  enableViaClass('#viewerOrbitButtonCell', !disable3DviewerNew);

  enableViaClass('#enableConeInterpolationTip', !disable3DviewerNew);

  const trayIcon = $('#enableTrayIconCheck').prop('checked');
  $('#selectTrayIconStyleCell').toggle(trayIcon);
  if (laststatus.driver.platform == "linux") {
    $('#trayIconNote').toggle(laststatus.misc.trayIcon && !trayIcon);
  }

  const enableKeyboardShortcuts = $('#enableKeyboardShortcuts').prop('checked');
  enableViaClass('#keyboardAssignmentPrompt', enableKeyboardShortcuts);
  enableViaClass('#keyboardAssignmentForm', enableKeyboardShortcuts);

  const enableGamepad = $('#enableGamepad').prop('checked');
  enableViaClass('#gamepadAssignmentPrompt', enableGamepad);
  enableViaClass('#gamepadAssignmentForm', enableGamepad);
  enableViaClass('#gamepadSettingsPanel', enableGamepad);

  let axis = $('#settingRotaryAxis').val();
  $('.rotary-x').toggle(axis == 'x');
  $('.rotary-y').toggle(axis == 'y');

  enableViaClass('.rotary-fake', !editorFakeRotary);
}

function applyAppSettings() {
  const disable3DviewerNew = !$('#enable3DviewerCheck').prop('checked');
  const disable3DskyboxNew = !$('#enable3DskyboxCheck').prop('checked');
  const disable3DgcodepreviewNew = !$('#enable3DgcodepreviewCheck').prop('checked');

  const reload = disable3DviewerNew != disable3Dviewer ||
    disable3DskyboxNew != disable3Dskybox ||
    disable3DgcodepreviewNew != disable3Dgcodepreview;

  disable3Dviewer = disable3DviewerNew;
  disable3Dskybox = disable3DskyboxNew;
  disable3Dgcodepreview = disable3DgcodepreviewNew;
  disableConeInterpolation = !$('#enableConeInterpolation').prop('checked');
  viewerOrbitButton = $('#viewerOrbitButton').val();
  setViewControls(viewerOrbitButton);

  setSettingBool('disable3Dviewer', disable3Dviewer);
  setSettingBool('disable3Dskybox', disable3Dskybox);
  setSettingBool('disable3Dgcodepreview', disable3Dgcodepreview);
  setSettingBool('disableConeInterpolation', disableConeInterpolation);
  setSettingString('viewerOrbitButton', viewerOrbitButton);

  if (laststatus.driver.platform == "win32" || laststatus.driver.platform == "linux") {
    socket.emit('trayIcon', {enabled: $('#enableTrayIconCheck').prop('checked'), style: $('#selectTrayIconStyle').val()});
    if (laststatus.driver.platform == "win32") {
      socket.emit('autoStart', $('#enableAutoStartCheck').prop('checked'));
    }
  }
  socket.emit('enableUpdates', $('#enableUpdatesCheck').prop('checked'));

  disable4thAxis = !$('#enable4thAxisCheck').prop('checked');
  setSettingBool('disable4thAxis', disable4thAxis);
  updateWcsHistory();

  if (laststatus.comms.connectionStatus < 2 || laststatus.machine.has4thAxis) {
    rotarySettings.enableLimitSwitch = $('#settingRotaryLimitSwitch').prop('checked');
    addRemoveClass($('#apinRow').toggle(rotarySettings.enableLimitSwitch), 'hidden', !rotarySettings.enableLimitSwitch);
  }

  let rotChanged = rotarySettings.orientation != $('#settingRotaryAxis').val();
  rotarySettings.orientation = $('#settingRotaryAxis').val();
  rotarySettings.fake = editorFakeRotary && !disable4thAxis;

  let rotOffsetX = parseFloat($('#settingRotaryOffsetX').val());
  let rotOffsetY = parseFloat($('#settingRotaryOffsetY').val());
  let rotOffsetZ = parseFloat($('#settingRotaryOffsetZ').val());
  if (unit == "in") {
    rotOffsetX *= 25.4;
    rotOffsetY *= 25.4;
    rotOffsetZ *= 25.4;
  }
  if (rotarySettings.offsetX != rotOffsetX || rotarySettings.offsetY != rotOffsetY || rotarySettings.offsetZ != rotOffsetZ) {
    rotChanged = true;
  }
  rotarySettings.offsetX = rotOffsetX;
  rotarySettings.offsetY = rotOffsetY;
  rotarySettings.offsetZ = rotOffsetZ;
  setSettingObject('rotarySettings', rotarySettings);
  updateRotaryAxis();

  spindleDelay(parseInt($('#spindleDelay').val()));

  disableZDist100 = $('#disableZDist100Check').prop('checked');
  disableZCont = $('#disableZContCheck').prop('checked');
  setSettingObject('disableZjog', {dist100: disableZDist100, cont: disableZCont});
  evaluateZJogDisable();

  jogDownModifier = Math.max(Math.min($('#jogDownModifier').val(), 100), 1);
  setSettingNumber('jogDownModifier', jogDownModifier);

  forceSoftLimits = $('#forceSoftLimitsCheck').prop('checked');
  setSettingBool('forceSoftLimits', forceSoftLimits);

  const themeId = $('#selectTheme').val();
  if (themeId != ThemeData.currentThemeId) {
    Theme.set(themeId);
  }

  applyKeyboardSettings();
  applyGamepadSettings();
  updateButtonTooltips();
  updateWidgetState();

  if (rotChanged && gcodeObject && gcodeObject.userData.flags.a) {
    regenerateGcodeObject();
  }

  if (reload) {
    reloadPage();
  }
}

function cancelAppSettings() {
  cancelGamepadSettings();
}

function showAppSettings(category) {
  if (laststatus.dummy) return; // not ready

  if (category) {
    category = category.split(':')[0];
  }

  if ($('#enable3DviewerCheck').length > 0) { // avoid reentrancy
    if (category) {
      const tab = $('#' + category + "SettingsTab");
      tab.click();
    }
    return;
  }

  Metro.dialog.create({
    clsDialog: 'dark',
    title: "<i class='fas fa-cog'></i> Settings",
    content: appSettingsDlg,
    width: 650,
    actions: [
      {
        caption: "OK",
        cls: "js-dialog-close success",
        onclick: applyAppSettings
      },
      {
        caption: "Cancel",
        cls: "js-dialog-close",
        onclick: cancelAppSettings
      },
    ],
  });

  for (let themeId in ThemeData.THEMES) {
    let theme = ThemeData.THEMES[themeId];
    $('#selectTheme').append('<option value="' + themeId + '" data-template="<span class=\'fas fa-fw fa-' + theme.ICON + '\'></span> $1">' + theme.DESCRIPTION + '</option>');
  }
  $('#selectTheme').val(ThemeData.currentThemeId);

  $('#enable3DviewerCheck').prop('checked', !disable3Dviewer);
  $('#enable3DskyboxCheck').prop('checked', !disable3Dskybox);
  $('#enable3DgcodepreviewCheck').prop('checked', !disable3Dgcodepreview);
  $('#enableConeInterpolation').prop('checked', !disableConeInterpolation);
  $('#viewerOrbitButton').val(viewerOrbitButton);

  if (laststatus.driver.platform == "win32" || laststatus.driver.platform == "linux") {
    $('#enableTrayIconCheck').prop('checked', laststatus.misc.trayIcon);
    $('#selectTrayIconStyle').val(laststatus.misc.trayIconStyle);
    if (laststatus.driver.platform == "win32") {
      $('#enableAutoStartCheck').prop('checked', laststatus.misc.autoStart);
    }
    else {
      $('#enableAutoStartCell').hide();
    }
  }
  else {
    $('#trayIconCell').hide();
    $('#enableAutoStartCell').hide();
  }
  $('#enableUpdatesCheck').prop('checked', laststatus.misc.enableUpdates);

  $('#spindleDelay').val(laststatus.misc.spindleDelay);

  $('#disableZDist100Check').prop('checked', disableZDist100);
  $('#disableZContCheck').prop('checked', disableZCont);
  $('#jogDownModifier').val(jogDownModifier);
  $('#forceSoftLimitsCheck').prop('checked', forceSoftLimits);

  $('#enable4thAxisCheck').prop('checked', !disable4thAxis);

  const has4thAxis = laststatus.comms.connectionStatus < 2 || laststatus.machine.has4thAxis;
  $('#settingRotaryLimitSwitch').prop('disabled', !has4thAxis)
  enableViaClass('#settingRotaryLimitIcon', has4thAxis);

  $('#settingRotaryLimitSwitch').prop('checked', rotarySettings.enableLimitSwitch);
  $('#settingRotaryAxis').val(rotarySettings.orientation);
  $('#settingRotaryFakeX, #settingRotaryFakeY').prop('checked', rotarySettings.fake && !disable4thAxis);
  $('#settingRotaryFakeX, #settingRotaryFakeY').prop('disabled', disable4thAxis);

  if (unit == "in") {
    $('#settingRotaryOffsetX, #settingRotaryOffsetY, #settingRotaryOffsetZ').attr('data-append', "inches");
    $('#settingRotaryOffsetX').val((rotarySettings.offsetX / 25.4).toFixed(3));
    $('#settingRotaryOffsetY').val((rotarySettings.offsetY / 25.4).toFixed(3));
    $('#settingRotaryOffsetZ').val((rotarySettings.offsetZ / 25.4).toFixed(3));
  }
  else {
    $('#settingRotaryOffsetX').val(rotarySettings.offsetX.toFixed(2));
    $('#settingRotaryOffsetY').val(rotarySettings.offsetY.toFixed(2));
    $('#settingRotaryOffsetZ').val(rotarySettings.offsetZ.toFixed(2));
  }

  editorFakeRotary = rotarySettings.fake;

  initKeyboardEditor();
  initGamepadEditor();

  if (category) {
    const tab = $('#' + category + "SettingsTab");
    tab.parent().addClass('active');
    const content = $(tab.attr('href'));
    content.addClass('active');
  }

  updateSettingsState();
}

function updateRotaryAxis() {
  if (rotarySettings.fake) {
    socket.emit('rotaryAxis', rotarySettings.orientation == 'y' ? 'x' : 'y');
  }
  else {
    socket.emit('rotaryAxis', 'a');
  }
  updateMachineCoordinates();
  updateGotoLimits();
}

function settingsSocketReady() {
  updateRotaryAxis();
}

function initSettings() {
  disable3Dviewer = getSettingBool('disable3Dviewer', false);
  disable3Dskybox = getSettingBool('disable3Dskybox', false);
  disable3Dgcodepreview = getSettingBool('disable3Dgcodepreview', false);
  disableConeInterpolation = getSettingBool('disableConeInterpolation', false);
  viewerOrbitButton = getSettingEnum('viewerOrbitButton', ["left", "middle"]);
  disable4thAxis = getSettingBool('disable4thAxis', false);

  $('#runSimBtn').parent().toggle(!disable3Dgcodepreview);

  const disableZjog = getSettingObject('disableZjog', {dist100: false, cont: false});
  disableZDist100 = disableZjog.dist100;
  disableZCont = disableZjog.cont;
  jogDownModifier = getSettingNumber('jogDownModifier', 100, 1, 100);
  forceSoftLimits = getSettingBool('forceSoftLimits', false);

  rotarySettings = getSettingObject('rotarySettings', {
    enableLimitSwitch: false,
    orientation: 'x',
    fake: false,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
  });
  if (rotarySettings.orientation != 'x') {
    rotarySettings.orientation = 'y';
  }
  if (disable4thAxis) {
    rotarySettings.fake = false;
  }

  if (localStorage.getItem('disabledWarnings')) {
    try {
      const warnings = JSON.parse(localStorage.getItem('disabledWarnings'));
      if (typeof warnings == "object") {
        disabledWarnings = warnings;
      }
    }
    // eslint-disable-next-line no-empty
    catch {}
  }

  addRemoveClass($('#apinRow').toggle(rotarySettings.enableLimitSwitch), 'hidden', !rotarySettings.enableLimitSwitch);
}

initSettings();
