"use strict";

var buttonsarray = [];
var macroCodeType = "gcode";
var currentEditMacro = undefined;
var currentEditMacroButton = false;
var failedAutorunButtons = [];

// eslint-disable-next-line no-unused-vars
var macroMenuIdx = undefined; // used in context menus

const JAVASCRIPT_LOAD_PREFIX = "// LOAD:"; // in dev mode (with the -devMode command line switch), javascript macros starting with this text will load from external text file

const fs = (typeof require == "function") ? require('fs') : undefined;

function saveMacroButtons() {
  localStorage.setItem('macroButtons', JSON.stringify(buttonsarray));
}

function populateMacroButtons(firstRun, safeMode) {
  $('#macroToolsBtn').parent().nextAll().remove();

  for (let i = 0; i < buttonsarray.length; i++) {
    const button = buttonsarray[i];

    if (firstRun && button.codetype == "javascript") {
      if (button.javascript && button.javascript.startsWith(JAVASCRIPT_LOAD_PREFIX)) {
        button.javascript = loadJavascriptFile(button.javascript);
      }
      if (button.jsrunonstartup && !safeMode) {
        try {
          executeJS(button.javascript);
          const icon = "";
          const source = "macros";
          const string = "Macro: <b>" + button.title + "</b> executed on startup!";
          const printLogCls = "fg-blue";
          printLogModern(icon, source, string, printLogCls);
        }
        catch(ex) {
          const icon = "";
          const source = "macros";
          const string = "Macro: <b>" + button.title + "</b> failed on startup!";
          const printLogCls = "fg-red";
          printLogModern(icon, source, string, printLogCls);
          printLogModern(icon, source, escapeHTML(ex.toString()), printLogCls);
          failedAutorunButtons.push(button);
        }
      }
    }

    // Handle old created buttons that didn't have a tooltip
    if (!button.tooltip) {
      button.tooltip = "";
    }

    let shortcut = "";
    let shortcutIcon = "";
    if (failedAutorunButtons.includes(button)) {
      shortcut = ": [Failed on autorun]";
      shortcutIcon = "fas fa-exclamation-triangle fa-fw fg-red";
    }
    else if (button.shortcut && button.shortcut.length > 0) {
      if (button.shortcut.startsWith("button ") || button.shortcut.startsWith("*button ")) {
        shortcut = ": [" + getGamepadButtonName(button.shortcut) + "]";
        shortcutIcon = "macrokbd-icon fas fa-gamepad fa-fw";
      }
      else {
        shortcut = ": [" + capitalizeShortcut(button.shortcut) + "]";
        shortcutIcon = "macrokbd-icon far fa-keyboard fa-fw";
      }
    }

    let codetypeDisplay = button.codetype;
    let buttonClass = "macrobtn-grbl";
    if (button.codetype == "javascript") {
      buttonClass = button.jsrunalways ? "macrobtn-always" : "macrobtn-js";
      if (button.jsrunonstartup) {
        codetypeDisplay = "js:autorun";
      }
    }

    const tooltip = button.tooltip ? `data-tippy-allowhtml="false" data-tippy-content="` + button.tooltip + `"` : "";
    const buttonHtml = `
      <button id="macroBtn` + i + `" class="` + buttonClass + ` m-1 command-button command-button-macro drop-shadow outline ` + button.colorClass + `" ` + tooltip + ` oncontextmenu="macroContextMenu(` + i + `)" onclick="runMacro('` + i + `');">
        <span data-tippy-content="Code Type: ` + button.codetype + `" class="macrotype">` + codetypeDisplay + `</span>
        <div class="macrotitle">
          <span class="` + button.icon + ` icon"></span>
          <span class="caption mt-2">` + button.title + `</span>
        </div>
        <span class="macrokbd"><i class="` + shortcutIcon + `"></i>` + shortcut + `</span>
      </button>
      `;

    $('#macros').append(buttonHtml);
  }
  $('#macros').append(`<small style="flex-basis:100%; text-align:center; padding-top: 8px;"><i class="fas fa-info-circle"></i>  Right click your Macro buttons to edit/sort/delete/export</small>`);

  saveMacroButtons();
  rebuildMacroGroups();
}

// Blocking function to load external script file in dev mode
function loadJavascriptFile(text) {
  if (fs) {
    const firstLine = text.split('\n', 1)[0];
    const filePath = firstLine.slice(JAVASCRIPT_LOAD_PREFIX.length).trim();
    try {
      const data = fs.readFileSync(filePath, 'utf8');
      return firstLine + "\n" + data;
    }
    catch (ex) {
      console.log(ex.toString());
    }
  }
  return text;
}

function onMacroShorcutKeyDown(event) {
  event.preventDefault();
  let newVal = keyNameFromDownEvent(event);
  if (newVal != "") {
    const inUse = keyInUse(newVal, true).inUse;
    if (inUse) {
      $('#alreadyAssignedWarnMacro').html("\"" + capitalizeShortcut(newVal) + "\" is already assigned to " + keyInUse(newVal, true).source + "<br>");
      $('#alreadyAssignedWarnMacro').show();
      $('#macrokeyboardshortcut').parent().removeClass('primary').addClass('alert');
    }
    else {
      $('#alreadyAssignedWarnMacro').hide();
      $('#macrokeyboardshortcut').val(capitalizeShortcut(newVal));
      $('#macrokeyboardshortcut').parent().removeClass('alert').addClass('primary');
      currentEditMacroButton = false;
      $('#macroShortcutHoldButtonDiv').hide();
    }
  }
}

function onMacroShortcutGetFocus() {
  $('#macrokeyboardshortcut').parent().removeClass('alert').addClass('primary');
  $('#alreadyAssignedWarnMacro').hide();
}

function onMacroShortcutLoseFocus() {
  $('#macrokeyboardshortcut').parent().removeClass('primary').removeClass('alert');
  $('#alreadyAssignedWarnMacro').hide();
}

function onMacroShortcutInputChange() {
  if ($('#macrokeyboardshortcut').val() == "") {
    $('#macrokeyboardshortcut').parent().removeClass('alert');
    $('#alreadyAssignedWarnMacro').hide();
  }
}

function editMacro(buttonIdx, fileName, script) {
  let button = undefined;
  let icon = "far fa-question-circle";
  let title = "";
  let codetype = "gcode"
  let gcode = "";
  let javascript = "";
  let color = "";
  let tooltip = "";
  let shortcut = "";
  let hold = false;
  let jsrunonstartup = "";
  let jsrunalways = "";
  currentEditMacroButton = false;

  if (buttonIdx >= 0) {
    button = buttonsarray[buttonIdx];
    icon = button.icon;
    title = button.title;
    codetype = button.codetype;
    gcode = button.gcode;
    javascript = button.javascript;
    color = button.colorClass;
    tooltip = button.tooltip;
    if (button.shortcut && button.shortcut.length > 0) {
      shortcut = button.shortcut;
      if (shortcut.startsWith("button ") || shortcut.startsWith("*button ")) {
        currentEditMacroButton = shortcut;
        shortcut = getGamepadButtonName(shortcut);
        hold = button.hold;
      }
      else {
        shortcut = capitalizeShortcut(shortcut);
      }
    }
    jsrunonstartup = button.jsrunonstartup ? "checked" : "";
    jsrunalways = button.jsrunalways ? "checked" : "";
  }
  else {
    if (script) {
      const ext = fileName.split('.').at(-1).toLowerCase();
      if (ext == "js") {
        title = fileName.slice(0, -3);
        codetype = "javascript";
        javascript = script;
      }
      else if (["gcode", "gc", "tap", "nc", "cnc"].includes(ext)) {
        title = fileName.slice(0, -ext.length - 1);
        gcode = script;
      }
      else {
        title = fileName;
        gcode = script;
      }
    }
  }

  if (codetype == "javascript" && javascript && javascript.startsWith(JAVASCRIPT_LOAD_PREFIX)) {
    javascript = loadJavascriptFile(javascript);
  }

  const macroTemplate = `<form id="macroEditForm">
  <div class="p-1 m-0">
      <div class="row mb-2" style="align-items:center;">
          <label class="cell-sm-2">Icon</label>
          <div class="cell-sm-5">
            <form class="inline-form">
              <div class="inline-form">
                <button class="button outline dark " type="button" id="GetIconPicker" data-iconpicker-input="#macroicon" data-iconpicker-preview="#IconPreview">Select Icon</button>
                <div class="h2 m-2">
                  <i id="IconPreview" class="` + icon + `"></i>
                </div>
              </div>
              <input id="macroicon" type="hidden" value="` + icon + `" data-editable="true" />
            </form>
          </div>
          <label class="cell-sm-1" style="padding:0;">Color</label>
          <div class="cell-sm-4">
            <select data-role="select" id="macrocolor" data-filter="false" class="compact-options">
              <option value="" selected>Default</option>
              <option value="primary">Blue</option>
              <option value="info">Light Blue</option>
              <option value="secondary">Blue-Gray</option>
              <option value="success">Green</option>
              <option value="alert">Red</option>
              <option value="warning">Orange</option>
              <option value="yellow">Yellow</option>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </div>
      </div>
      <div class="row mb-2">
          <label class="cell-sm-2">Label</label>
          <div class="cell-sm-10">
              <input id="macrotitle" type="text" value="` + escapeHTML(title) + `" data-editable="true">
          </div>
      </div>
      <div class="row mb-2">
          <label class="cell-sm-2">Tooltip</label>
          <div class="cell-sm-10">
              <input id="macrotooltip" type="text" value="` + escapeHTML(tooltip) + `" data-editable="true">
          </div>
      </div>
      <div class="row">
          <div class="cell-sm-2" style="padding:0px;">
            <ul data-tabs-position="vertical" data-role="tabs">
              <li id="editorGcodeModeTab" onclick="editorGcodeMode();"><a href="#">G-code</a></li>
              <li id="editorJavascriptModeTab" onclick="editorJavascriptMode();"><a href="#">JavaScript</a></li>
            </ul>
          </div>
          <div class="cell-sm-10">
            <div id="macroGcodeEditField" class="mb-2">
              <span class="text-small">Enter G-code to execute</span>
              <textarea wrap="off" id="macrogcode" type="text" value="" style="overflow-y: auto; height: calc(100vh - 540px); resize: none;" rows="4"  data-editable="true"></textarea>
            </div>
            <div id="macroJavascriptEditField" style="display:none;" >
              <span class="text-small">Enter JavaScript code to execute</span>
              <span class="far fa-question-circle" data-tippy-placement="top-start" data-tippy-content="You can prototype your code using the browser's development console.<br>Press Ctrl+Shift+I to activate it."></span>
              <textarea wrap="off" id="macrojs" type="text" value="" style="overflow-y: auto; height: calc(100vh - 568px); resize: none; tab-size: 2;" rows="4"  data-editable="true"></textarea>
              <div class="row">
                <div style="margin-left:12px;">
                  <input type="checkbox" data-role="checkbox" data-caption="Autorun on startup" data-caption-position="left" data-style="2" id="jsRunOnStartup" ` + jsrunonstartup + `>
                </div>
                <span class="far fa-question-circle ml-1 mt-2" data-tippy-content="The macro script will execute on startup. You can suppress autorun macros with the <b>-safeMode</b> command line parameter"></span>
                <div style="margin-left:12px;">
                  <input type="checkbox" data-role="checkbox" data-caption="Can run while a job is in progress" data-caption-position="left" data-style="2" id="jsRunAlways" ` + jsrunalways + `>
                </div>
                <span class="far fa-question-circle ml-1 mt-2" data-tippy-content="Normally macros are disabled while a job is actively streaming because most of the functionality will interfere with the operation.<br>
This setting is for the rare cases when you have a macro that is needed during that time, for example for some emergency action."></span>
              </div>
            </div>
          </div>
      </div>
      <div class="row mb-2">

          <label class="cell-sm-2">Shortcut</label>
          <div class="cell-sm-10">
            <div style="display:flex;">
              <input id="macrokeyboardshortcut" readonly class="macrokeyboardshortcutinput" type="text" value="` + escapeHTML(shortcut) + `" data-role="input" data-clear-button="true" data-editable="true"
                onfocus="onMacroShortcutGetFocus()" onblur="onMacroShortcutLoseFocus()" onchange="onMacroShortcutInputChange()">
              <div  style="padding-left:10px;" id="macroShortcutHoldButtonDiv">
                <input type="checkbox" data-role="checkbox" data-style="2" data-caption="Hold" id="macroShortcutHoldButton"` + (hold ? 'checked' : '') + ` />
              </div>
            </div>
            <span class="text-small fg-red" id="alreadyAssignedWarnMacro" style="display: none; position:absolute; bottom:-20px;"></span>
            <span class="text-small">Click above to assign a new Keyboard / Gamepad Shortcut to the action.<br>Ctrl, Alt and Shift can be added to create key combinations.</span>
          </div>
      </div>
    </div>
  </form>`

  currentEditMacro = button;
  Metro.dialog.create({
    title: buttonIdx >= 0 ? "Edit Macro" : "New Macro",
    clsDialog: "dark",
    width: 600,
    content: macroTemplate,
    dataToTop: true,
    actions: [{
        caption: "Apply",
        cls: "js-dialog-close success",
        onclick: function() {
          if (buttonIdx < 0) {
            buttonsarray.push({});
            button = buttonsarray.at(-1);
            const activeGroup = macroGroupView == 0 ? 0 : Math.max(0, macroGroupsLower.indexOf(currentMacroGroupLower));
            button.group = macroGroups[activeGroup];
          }
          button.icon = $('#macroicon').val();
          button.title = $('#macrotitle').val();
          button.codetype = macroCodeType;
          button.gcode = $('#macrogcode').val();
          button.javascript = $('#macrojs').val();
          button.colorClass = $('#macrocolor').val();
          button.tooltip = $('#macrotooltip').val();
          button.shortcut = currentEditMacroButton || $('#macrokeyboardshortcut').val().toLowerCase();
          button.hold = currentEditMacroButton && $('#macroShortcutHoldButton').is(':checked');
          button.jsrunonstartup = $('#jsRunOnStartup').is(':checked');
          button.jsrunalways = $('#jsRunAlways').is(':checked');
          const failed = failedAutorunButtons.indexOf(button);
          if (failed >= 0) {
            failedAutorunButtons.splice(failed, 1);
          }
          populateMacroButtons();
          currentEditMacro = undefined;
        }
      },
      {
        caption: "Cancel",
        cls: "js-dialog-close",
        onclick: function() {
          currentEditMacro = undefined;
        }
      }
    ]
  });

  $('#macrokeyboardshortcut').on('keydown', onMacroShorcutKeyDown);
  $('#macroShortcutHoldButtonDiv').toggle(!!currentEditMacroButton);

  IconPicker.Init({
    // Required: You have to set the path of IconPicker JSON file to "jsonUrl" option. e.g. '/content/plugins/IconPicker/dist/iconpicker-1.5.0.json'
    jsonUrl: serverURL + '/lib/furcanIconPicker/iconpicker-1.5.0.json',
    searchPlaceholder: 'Search Macro Icon',
    showAllButton: 'Show All',
    cancelButton: 'Cancel',
    noResultsFound: 'No results found.', // v1.5.0 and the next versions
    borderRadius: '0px', // v1.5.0 and the next versions
  });
  // Select your Button element (ID or Class)
  IconPicker.Run('#GetIconPicker');

  $('#macrocolor').val(color).trigger("change");
  $('#macrogcode').val(gcode);
  $('#macrojs').val(javascript);

  if (codetype == "gcode") {
    $('#editorJavascriptModeTab').removeClass('active');
    $('#editorGcodeModeTab').addClass('active');
    editorGcodeMode();
  }
  else if (codetype == "javascript") {
    $('#editorGcodeModeTab').removeClass('active');
    $('#editorJavascriptModeTab').addClass('active');
    editorJavascriptMode();
  }
}

function createMacro() {
  editMacro(-1);
}

function createMacroFromFile() {
  const loadFileParams = {
    id: "scripts",
    title: "Import Script",
    filters: [
      {name: "JavaScript files", extensions: ["js"]},
      {name: "G-code files", extensions: ["gcode", "gc", "tap", "nc", "cnc"]},
      {name: "All files", extensions: ["*"]},
    ],
    showErrorDlg: true,
  };

  invokeOpenDialogReadFile(loadFileParams).then(({filePath, data}) => {
    editMacro(-1, filePath.split(/[/\\]/).at(-1), data);
  });
}

function macrosDocReady() {
  if (localStorage.getItem('macroButtons')) {
    try {
      const val = JSON.parse(localStorage.getItem('macroButtons'));
      if (Array.isArray(val)) {
        buttonsarray = val;
      }
    }
    // eslint-disable-next-line no-empty
    catch {}
  }

  const urlParams = new URLSearchParams(window.location.search);
  const safeMode = urlParams.get("safeMode") == "true";
  populateMacroButtons(true, safeMode);

  const groupSettings = getSettingObject('macroGroupView', {tabVisibility: 2, currentGroupLower: ""});
  macroGroupView = groupSettings.tabVisibility;
  if (macroGroupView != 0 && macroGroupsLower.includes(groupSettings.currentGroupLower)) {
    currentMacroGroupLower = groupSettings.currentGroupLower;
  }
  else {
    currentMacroGroupLower = "";
  }

  setMacroGroupView(macroGroupView);
}

function editorGcodeMode() {
  macroCodeType = "gcode";
  $('#macroGcodeEditField').show()
  $('#macroJavascriptEditField').hide()
}

function editorJavascriptMode() {
  macroCodeType = "javascript";
  $('#macroJavascriptEditField').show()
  $('#macroGcodeEditField').hide()
}

function executeJS(js) {
  Function(`
    "use strict";
    ` + js + `
  `)();
}

// Not used, kept for backwards compatibility
function runJsMacro(macroIdx) {
  const macro = buttonsarray[macroIdx];
  if (macro.jsrunonstartup) {
    Metro.toast.create("Macro <b>" + macro.title + "</b> is an autorun macro, it runs when Groove Control starts. You cannot run it using the button.", null, 3000, "bg-darkRed fg-white")
  }
  else {
    executeJS(macro.javascript);
  }
}

function runMacro(macroIdx) {
  const macro = buttonsarray[macroIdx];
  if (macro.codetype == "gcode") {
    if (laststatus.comms.connectionStatus != 2) {
      Metro.toast.create("Macro <b>" + macro.title + "</b> is a G-code macro. It can only run when the machine is idle.", null, 3000, "bg-darkRed fg-white")
      return;
    }
    sendGcode(macro.gcode);
  }
  else if (macro.codetype == "javascript") {
    if (macro.jsrunonstartup) {
      Metro.toast.create("Macro <b>" + macro.title + "</b> is an autorun macro and runs when Groove Control starts. You cannot run it manually.", null, 3000, "bg-darkRed fg-white")
    }
    else if (laststatus.comms.connectionStatus == 3 && !macro.jsrunalways) {
      Metro.toast.create("Macro <b>" + macro.title + "</b> is not allowed to run while a job is in progress.", null, 3000, "bg-darkRed fg-white")
    }
    else {
      executeJS(macro.javascript);
    }
  }
}

function macroContextMenu(buttonIdx) {
  macroMenuIdx = buttonIdx;

  // find where the button is in the visible order
  let visIdx = undefined;
  let visCount = 0;
  for (let i = 0; i < buttonsarray.length; i++) {
    if (isMacroVisible(buttonsarray[i])) {
      if (i == buttonIdx) {
        visIdx = visCount;
      }
      visCount++;
    }
  }

  $('#moveMacroLeft').attr('disabled', visIdx == undefined || visIdx == 0);
  $('#moveMacroRight').attr('disabled', visIdx == undefined || visIdx == visCount - 1);

  const menu = $('#macroContextMenu');
  menu.css({
    visibility: 'hidden',
    display: 'block',
  });
  const offset = $('#macroBtn' + buttonIdx).offset();
  const menuRect = menu[0].getBoundingClientRect();
  const parentRect = document.body.getBoundingClientRect();
  const left = Math.max(Math.min(offset.left + 20, parentRect.right - menuRect.width - 4), 0);
  const top = Math.max(Math.min(offset.top + 20, parentRect.bottom - menuRect.height - 4), 0);

  menu.css({
    left: left,
    top: top,
    visibility: 'visible',
  }).data('dropdown').close(true);
  $('#macroContextToggle').click();
}

function moveMacro(index, direction) {
  const button = buttonsarray[index];
  if (direction == -1) {
    // find the previous visible button and move before it. there must be one or the option won't be available
    for (let i = index - 1; i >= 0; i--) {
      if (isMacroVisible(buttonsarray[i])) {
        buttonsarray.splice(index, 1);
        buttonsarray.splice(i, 0, button);
        populateMacroButtons();
        return;
      }
    }
  }
  if (direction == 1) {
    // find the next visible button and move after it. there must be one or the option won't be available
    for (let i = index + 1; i < buttonsarray.length; i++) {
      if (isMacroVisible(buttonsarray[i])) {
        buttonsarray.splice(index, 1);
        buttonsarray.splice(i, 0, button);
        populateMacroButtons();
        return;
      }
    }
  }
}

function confirmMacroDelete(buttonIdx) {

  Metro.dialog.create({
    title: "<i class='fas fa-trash'></i> Delete Macro",
    content: `Are you sure you want to delete the Macro: ` + buttonsarray[buttonIdx].title,
    toTop: false,
    //width: '60%',
    clsDialog: 'dark',
    actions: [{
        caption: "Delete",
        cls: "js-dialog-close alert",
        onclick: function() {
          buttonsarray.splice(buttonIdx, 1);
          populateMacroButtons();
        }
      },
      {
        caption: "Cancel",
        cls: "js-dialog-close",
        onclick: function() {}
      }
    ]
  });
}

const macroFileFilters = [
  {name: "JSON files", extensions: ["json"]},
  {name: "All files", extensions: ["*"]},
];

function backupMacro(index) {
  const blob = new Blob([JSON.stringify(buttonsarray[index], null, 2)], {type: "plain/text"});

  const saveFileParams = {
    id: "macros",
    title: "Export Macro",
    filters: macroFileFilters,
    showErrorDlg: true,
    fileName: 'control-macro-backup-' + buttonsarray[index].title + '.json'
  };
  invokeSaveAsDialogNew(blob, saveFileParams);
}

function backupMacroAll() {
  const blob = new Blob([JSON.stringify(buttonsarray, null, 2)], {type: "plain/text"});
  const date = new Date();

  const saveFileParams = {
    id: "macros",
    title: "Backup Macros",
    filters: macroFileFilters,
    showErrorDlg: true,
    fileName: 'macro-backup-' + date.yyyymmdd() + '.json'
  };
  invokeSaveAsDialogNew(blob, saveFileParams);
}

function macroReadError(message) {
  Metro.dialog.create({
    title: "File read error",
    clsDialog: "dark",
    width: 600,
    content: escapeHTML(message || "Unspecified Error"),
    dataToTop: true,
    actions: [{
        caption: "OK",
        cls: "js-dialog-close alert",
        onclick: function() {}
      }
    ]
  });
}

function importMacroBackupFile() {
  const loadFileParams = {
    id: "macros",
    title: "Import Macro",
    filters: macroFileFilters,
    showErrorDlg: true,
  };

  // eslint-disable-next-line no-unused-vars
  invokeOpenDialogReadFile(loadFileParams).then(({filePath, data}) => {
    try {
      const newMacro = JSON.parse(data);
      if (!Array.isArray(newMacro) && newMacro.title != undefined && newMacro.codetype != undefined) {
        const activeIdx = macroGroupView == 0 ? 0 : Math.max(0, macroGroupsLower.indexOf(currentMacroGroupLower));
        newMacro.group = macroGroups[activeIdx];
        if (newMacro.class != undefined) {
          newMacro.colorClass = newMacro.class;
          delete newMacro.class;
        }
        if (newMacro.macrokeyboardshortcut != undefined) {
          newMacro.shortcut = newMacro.macrokeyboardshortcut;
          delete newMacro.macrokeyboardshortcut;
        }
        buttonsarray.push(newMacro);
        populateMacroButtons();
      }
      else {
        macroReadError("JSON error: Invalid macro backup.");
      }
    }
    catch (error) {
      macroReadError(error.message);
    }
  });
}

function importMacroAll() {
  const loadFileParams = {
    id: "macros",
    title: "Import All",
    filters: macroFileFilters,
    showErrorDlg: true,
  };

  // eslint-disable-next-line no-unused-vars
  invokeOpenDialogReadFile(loadFileParams).then(({filePath, data}) => {
    try {
      const newButtons = JSON.parse(data);
      if (newButtons && Array.isArray(newButtons)) {
        buttonsarray = newButtons;
        for (let newMacro of buttonsarray) {
          if (newMacro.class != undefined) {
            newMacro.colorClass = newMacro.class;
            delete newMacro.class;
          }
          if (newMacro.macrokeyboardshortcut != undefined) {
            newMacro.shortcut = newMacro.macrokeyboardshortcut;
            delete newMacro.macrokeyboardshortcut;
          }
        }
        populateMacroButtons();
      }
      else {
        macroReadError("JSON error: Invalid list of macros.");
      }
    }
    catch (error) {
      macroReadError(error.message);
    }
  });
}

///////////////////////////////////////////////////////////////////////////////
// Group management

var macroGroupView = 2; // 0 - hidden, 1 - horizontal, 2 - vertical
var currentMacroGroupLower = ""; // empty when macroTabView is 0

var macroGroups = [""]; // first item is always empty string
var macroGroupsLower = [""];

// eslint-disable-next-line no-useless-assignment
var selectedMacroGroup = undefined; // used in context menus

function saveMacroGroupView() {
  setSettingObject('macroGroupView', {tabVisibility: macroGroupView, currentGroupLower: currentMacroGroupLower});
}

function setCurrentMacroGroup(groupLower) {
  if (currentMacroGroupLower != groupLower) {
    currentMacroGroupLower = groupLower;
    saveMacroGroupView();
  }
}

function sanitizeGroupName(string) {
  return (string == undefined) ? "" : string.replaceAll(/[&<>"']/g, ' ');
}

function isMacroVisible(button) {
  if (macroGroupView == 0) return true;
  if (button.group == undefined) {
    return currentMacroGroupLower == "";
  }
  else {
    return button.group.toLowerCase() === currentMacroGroupLower;
  }
}

function refreshMacroVisibility() {
  for (let i = 0; i < buttonsarray.length; i++) {
    $('#macroBtn' + i).toggle(isMacroVisible(buttonsarray[i]));
  }
}

function renameMacroGroup(groupIdx) {
  const dialogContent = `
<div class="row mb-2">
<label class="cell-sm-4 pt-1">Group Name:</label>
<div class="cell-sm-6">
<input id="macroGroupRename" data-role="input" data-clear-button="false" data-editable="true" />
</div>
</div>
`;
  Metro.dialog.create({
    title: "Rename Macro Group",
    clsDialog: "dark",
    width: 600,
    content: dialogContent,
    dataToTop: true,
    actions: [{
        caption: "Apply",
        cls: "js-dialog-close success",
        onclick: function() {
          const oldName = macroGroups[groupIdx];
          const oldNameLower = oldName.toLowerCase();
          const newName = sanitizeGroupName($('#macroGroupRename').val());
          if (currentMacroGroupLower == oldNameLower) {
            setCurrentMacroGroup(newName.toLowerCase());
          }
          let saveRequired = false;
          for (let i = 0; i < buttonsarray.length; i++) {
            const button = buttonsarray[i];
            if (button.group != undefined && button.group.toLowerCase() == oldNameLower) {
              button.group = newName;
              saveRequired = true;
            }
          }

          if (saveRequired) {
            saveMacroButtons();
          }
          rebuildMacroGroups();
          selectedMacroGroup = undefined;
        }
      },
      {
        caption: "Cancel",
        cls: "js-dialog-close",
        onclick: function() {}
      }
    ]
  });

  $('#macroGroupRename').val(macroGroups[groupIdx]);}

function selectMacroTab(groupIdx) {
  setCurrentMacroGroup(macroGroupsLower[groupIdx]);
  refreshMacroVisibility();
}

function macroTabContextMenu(event, groupIdx) {
  selectedMacroGroup = groupIdx;

  $('#macroTabContextMenu').css({
    left: event.clientX,
    top: event.clientY
  }).data('dropdown').close(true);
  $('#macroTabContextToggle').click();
}

function createMacroTabs(tabs, activeIdx) {
  tabs.empty();
  let lineHtml = `<li onclick="selectMacroTab(0);"` + (activeIdx == 0 ? `class="active"` : "") + `><a href="#">Default</a></li>`;
  tabs.append(lineHtml);
  for (let i = 1; i < macroGroups.length; i++) {
    lineHtml = `<li onclick="selectMacroTab(` + i + `);" oncontextmenu="macroTabContextMenu(event, ` + i + `)"` +
    (activeIdx == i ? `class="active"` : "") + `><a href="#">` + macroGroups[i] + `</a></li>`;
    tabs.append(lineHtml);
  }
}

function setMacroGroupView(view) {
  $('#macroHorGroups > a > .icon').toggle(view == 1);
  $('#macroVertGroups > a > .icon').toggle(view == 2);
  $('#macroHideGroups > a > .icon').toggle(view == 0);
  $('#macroHorizontalTabs').parent().toggle(view == 1);
  $('#macroVerticalTabs').parent().toggle(view == 2);

  if (macroGroupView != view) {
    macroGroupView = view;
    saveMacroGroupView();
  }
  if (view == 0) {
    setCurrentMacroGroup("");
    $('#macros').css('height', '100%');
  }
  else {
    const activeIdx = Math.max(0, macroGroupsLower.indexOf(currentMacroGroupLower));
    setCurrentMacroGroup(macroGroupsLower[activeIdx]);
    createMacroTabs($(view == 1 ? '#macroHorizontalTabs' : '#macroVerticalTabs'), activeIdx);
    $('#macros').css('height', view == 1 ? 'calc(100% - 30px)' : '100%');
  }

  refreshMacroVisibility();
}

// Rebuilds the group data from the group field of every button
function rebuildMacroGroupNames() {
  macroGroups = [""];
  macroGroupsLower = [""];
  for (const button of buttonsarray) {
    const groupName = sanitizeGroupName(button.group);
    const groupNameLower = groupName.toLowerCase();
    if (!macroGroupsLower.includes(groupNameLower)) {
      macroGroups.push(groupName);
      macroGroupsLower.push(groupNameLower);
    }
  }

  macroGroups.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  macroGroupsLower = macroGroups.map((x) => x.toLowerCase());
}

function rebuildMacroGroups() {
  rebuildMacroGroupNames();

  const activeIdx = macroGroupView == 0 ? 0 : Math.max(0, macroGroupsLower.indexOf(currentMacroGroupLower));
  setCurrentMacroGroup(macroGroupsLower[activeIdx]);
  if (macroGroupView == 1) {
    createMacroTabs($('#macroHorizontalTabs'), activeIdx);
  }
  if (macroGroupView == 2) {
    createMacroTabs($('#macroVerticalTabs'), activeIdx);
  }

  refreshMacroVisibility();
}

function moveMacroToGroup(buttonIdx) {
  let dialogContent = `
<div class="row mb-2">
  <label class="cell-sm-3 pt-1" data-tippy-content="Move to existing group">Group:</label>
  <div class="cell-sm-9">
  <select id="macroGroup" class="compact-options" data-role="select" data-filter="false" onchange="if (Number($('#macroGroup').val()) == -1) $('#macroGroupNameRow').show(); else $('#macroGroupNameRow').hide()">
    <option value="0">Default</option>
`;

  for (let i = 1; i < macroGroups.length; i++) {
    dialogContent += `
<option value="` + i + `">` + macroGroups[i] + `</option>
`;
  }

  dialogContent += `
    <option value="-1">&amp;lt;New Group&amp;gt;</option>
  </select>
  </div>
</div>
<div id="macroGroupNameRow" class="row mb-2">
  <label class="cell-sm-3 pt-1" data-tippy-content="Enter the name for the new group">Group Name:</label>
  <div class="cell-sm-9">
    <input id="macroGroupName" data-role="input" data-clear-button="false" data-editable="true" />
  </div>
</div>
`;

  Metro.dialog.create({
    title: "Move Macro To Group",
    clsDialog: "dark",
    width: 500,
    content: dialogContent,
    dataToTop: true,
    actions: [{
        caption: "Apply",
        cls: "js-dialog-close success",
        onclick: function() {
          let groupIdx = Number($('#macroGroup').val());
          if (groupIdx != -1) {
            buttonsarray[buttonIdx].group = macroGroups[groupIdx];
          }
          else {
            let groupName = $('#macroGroupName').val();
            groupName = sanitizeGroupName(groupName);
            const groupNameLower = groupName.toLowerCase();
            groupIdx = (groupNameLower == "default") ? 0 : macroGroupsLower.indexOf(groupNameLower);
            if (groupIdx == -1) {
              macroGroups.push(groupName);
              macroGroupsLower.push(groupNameLower);
              buttonsarray[buttonIdx].group = groupName;
            }
            else {
              buttonsarray[buttonIdx].group = macroGroups[groupIdx];
            }
          }

          saveMacroButtons();
          rebuildMacroGroups();
        }
      },
      {
        caption: "Cancel",
        cls: "js-dialog-close",
        onclick: function() {}
      }
    ]
  });

  const groupName = sanitizeGroupName(buttonsarray[buttonIdx].group);
  const groupNameLower = groupName.toLowerCase();
  const groupIdx = Math.max(0, macroGroupsLower.indexOf(groupNameLower));
  $('#macroGroup').val(groupIdx);
}
