"use strict";

var settingsUIConstructed = false;
var editedGrblParams = {};
var settingsFilterIndex;
const prioritySettings = ["$22"]; // change homing setting first because it can prevent soft limits from being set (grblHAL)

var fluidncConfig = "";
var fluidncConfigYaml = undefined;

const backupFileFilters = [
  {name: "TXT files", extensions: ["txt"]},
  {name: "All files", extensions: ["*"]},
];

function loadGrblBackupFile() {
  const loadFileParams = {
    id: "settings",
    title: "Restore Settings",
    filters: backupFileFilters,
    showErrorDlg: true,
  };

  // eslint-disable-next-line no-unused-vars
  invokeOpenDialogReadFile(loadFileParams).then(({filePath, data}) => {
    editedGrblParams = {};
    $('#settingsModifiedFilter:checkbox').prop('checked', false);
    toggleModifiedFilter(false);

    data = data.split(/\r?\n/);
    for (const line of data) {
      if (!line.startsWith("$I=")) {
        const parts = line.split('=');
        const key = parts[0].substring(1);
        const value = parts[1];
        const inputElement = $('#val-' + key + '-input');

        if (grblSettingsTemplate[key] == undefined || grblSettingsTemplate[key].type == "text") {
          inputElement.val(value); // treat unknown properties like strings
        } else {
          inputElement.val(parseFloat(value));
        }
      }
    }

    setTimeout( () => {
      updateDirSettingChecks();
      checkifchanged();
    }, 0);
  });
}

// Retrieve backups from localStorage
function readParamsBackups() {
  if (localStorage.getItem('grblParamsBackups') != null) {
    try {
      const backups = JSON.parse(localStorage.getItem('grblParamsBackups'));
      if (Array.isArray(backups)) {
        return backups;
      }
    // eslint-disable-next-line no-empty
    } catch {}
  }
  return [];
}

function populateRestoreMenu() {
  const backups = readParamsBackups();

  // Get the dropdown menu element
  const backupMenu = document.getElementById('restoreBackupMenu');

  // Clear existing menu items (in case you're calling this multiple times)
  backupMenu.innerHTML = '';

  // Loop through each backup and create a list item for it
  backups.forEach((backup, index) => {
    const backupItem = document.createElement('li');

    // Format the timestamp (you can format it as needed)
    const formattedTimestamp = new Date(backup.timestamp).toLocaleString(); // Adjust formatting as needed

    // Create the list item HTML content
    backupItem.innerHTML = `
      <a href="#" onclick="restoreAutoBackup(${index})">
        <i class="fas fa-clock fa-fw"></i>
        Restore AutoBackup: ${formattedTimestamp} (${backup.note || 'No note'})
      </a>
    `;

    // Append the list item to the dropdown menu
    backupMenu.appendChild(backupItem);
  });
}

function autoBackup(note) {
  const timestamp = new Date().toISOString(); // Generate current timestamp
  const currentParams = {
    machinetype: laststatus.machine.name,
    note: note,
    timestamp: timestamp,
    grblParams: {
      ...grblParams // Spread Operator copy
    }
  }; // Add timestamp to the current parameters

  let backups = readParamsBackups();

  // Add the current backup to the beginning of the array
  backups.unshift(currentParams);

  // Trim backups to keep only the last 20
  if (backups.length > 20) {
    backups = backups.slice(0, 20);
  }

  // Save the updated backups array back to localStorage
  localStorage.setItem('grblParamsBackups', JSON.stringify(backups));

  // Optionally, add your existing save functionality here
}

function restoreAutoBackup(index) {
  const backups = readParamsBackups();
  const selectedBackup = backups[index];

  // Retrieve grblParams from the backup
  const grblParamsBackup = selectedBackup.grblParams;

  editedGrblParams = {};
  $('#settingsModifiedFilter:checkbox').prop('checked', false);
  toggleModifiedFilter(false);

  // Iterate through the keys in the grblParams object and apply them using jQuery
  for (let key in grblParamsBackup) {
    const paramValue = grblParamsBackup[key];
    const key2 = key.substr(1);
    const inputElement = $('#val-' + key2 + '-input');

    if (grblSettingsTemplate[key2] == undefined || grblSettingsTemplate[key2].type == "text") {
      inputElement.val(paramValue);
    } else {
      const parsedValue = parseFloat(paramValue);

      // Check if the parsed value is a valid number
      if (!isNaN(parsedValue)) {
        // Update the input field based on the parameter using jQuery

        if (inputElement.length) {
          inputElement.val(parsedValue); // Apply the value to the input field
        }
      } else {
        console.warn(`Invalid value for ${key}: ${paramValue}`);
      }
    }
  }

    setTimeout( () => {
      updateDirSettingChecks();
      checkifchanged();
    }, 0);
}


function backupGrblSettings() {
  autoBackup("Manual Backup");

  const EOL = laststatus.driver.platform == "win32" ? "\r\n" : "\n";

  let grblBackup = "";
  for (let key in grblParams) {
    const key2 = key.substr(1);

    const template = grblSettingsTemplate[key2];
    if (template !== undefined && template.type != "text") {
      grblBackup += key + "=" + grblParams[key] + "  ;  " + template.title + EOL;
    } else {
        grblBackup += key + "=" + grblParams[key] + EOL;
    }
  }
  if (laststatus.machine.name.length > 0) {
    grblBackup += "$I=" + laststatus.machine.name + EOL;
  }
  const blob = new Blob([grblBackup], {
    type: "plain/text"
  });
  const date = new Date();

  const saveFileParams = {
    id: "settings",
    title: "Backup Settings",
    filters: backupFileFilters,
    showErrorDlg: true,
  };

  if (laststatus.machine.name.length > 0) {
    saveFileParams.fileName = 'grbl-settings-backup-' + laststatus.machine.name + "-" + date.yyyymmdd() + '.txt';
  } else {
    saveFileParams.fileName = 'grbl-settings-backup-' + date.yyyymmdd() + '.txt';
  }
  invokeSaveAsDialogNew(blob, saveFileParams);
}

function grblSaveSettings() {
  autoBackup("Updated Grbl Settings");
  const toSaveCommandsFirst = [];
  const toSaveCommandsSecond = [];
  const saveProgressBar = $('#grblSaveProgress').data('progress');

  // Only send values that changed
  for (let key in editedGrblParams) {
    const newVal = editedGrblParams[key];
    if (prioritySettings.includes(key)) {
      toSaveCommandsFirst.push(key + '=' + newVal);
    } else {
      toSaveCommandsSecond.push(key + '=' + newVal);
    }
  }

  let toSaveCommands = [...toSaveCommandsFirst, ...toSaveCommandsSecond];

  if (toSaveCommands.length > 0) {
    let counter = 0;
    // Blank the dialog
    if (saveProgressBar) {
      saveProgressBar.val(0);
    }
    $('#grblNewParam').html("")
    $('#grblNewParamVal').html("")
    // Open Dialog savingGrblSettingsProgress
    Metro.dialog.open('#savingGrblSettingsProgress')
    const sendInterval = setInterval(function() {
      const newParam = toSaveCommands[counter].split("=")[0];
      const newParamKey = newParam.substr(1);
      let newParamName = "unknown";
      if (grblSettingsTemplate[newParamKey] !== undefined) {
        newParamName = grblSettingsTemplate[newParamKey].title;
      }
      const newParamVal = toSaveCommands[counter].split("=")[1];
      $('#grblNewParam').html("<code>" + newParam + " : " + newParamName + "</code>")
      $('#grblNewParamVal').html("<code>" + newParamVal + "</code>")

      if (saveProgressBar) {
        saveProgressBar.val(counter / toSaveCommands.length * 100);
      }
      //
      sendGcode(toSaveCommands[counter] + "\n");
      counter++;
      if (counter === toSaveCommands.length) {
        // Finished running
        clearInterval(sendInterval);
        grblParams = {};
        toSaveCommands = [];
        setTimeout(askToResetOnGrblSettingsChange, 1000); // Just to show settings was written
      }
    }, 400); // send another command every 400ms
  }

}
function grblSettings(data) {
  const grblconfig = data.split('\n');
  for (const line of grblconfig) {
    const key = line.split('=')[0];
    const param = line.split(/[= ;(]/)[1];
    grblParams[key] = param;
  }

  $('#grblSettings').show();

  if (laststatus.machine.firmware.platform == "FluidNC") {
    $('#backupSettingsGroup').hide();
    $('#grbl-settings-tab-title').html('FluidNC Settings (read-only)');
  } else {
    $('#backupSettingsGroup').show();
    if (laststatus.machine.firmware.platform == "grblHAL") {
      $('#grbl-settings-tab-title').html('grblHAL Settings');
    } else {
      $('#grbl-settings-tab-title').html('Grbl Settings');
    }
  }

  const homingEnabled = grblParams.$22 > 0;
  $('#homeBtn, #homeSingleMenu').attr('disabled', !homingEnabled);
  addRemoveClass('#gotoXMinMpos, #gotoXMaxMpos, #gotoYMinMpos, #gotoYMaxMpos, #gotoZMinMpos, #gotoZMaxMpos, #gotoAMinMpos, #gotoAMaxMpos', 'disabled', !homingEnabled);
  addRemoveClass('#gotozeroZmPosXYwPos, #gotozeroMPos', 'disabled', !homingEnabled);

  updateGotoLimits();
  if (!isJogWidget && webgl) {
    updateMachineCoordinates();
  }
  updateHomeAxes();

  if (laststatus.machine.firmware.platform == "grblHAL") {
    // grblHAL - enable Servo Buttons if Spindle PWM == 50hz (Ivo: HUH?)
    $('.servo-active').toggle(grblParams.$33 == 50);
  }

  updateToolOnSValues();

  jogOverride(getSettingNumber('jogOverride', 100, 1, 100));
}

function grblPopulate() {
  if (isJogWidget) return;

  $('#grblconfig').show();
  $('#grblconfig').empty();
  let template = `
  <form id="grblSettingsTable">

  <div id="grbl-settings-advanced">
      <div id="grblSettingsTableView">
        <style>
          .help-icon {
            font-size: 16px;
            position: absolute;
            right: 0px;
            top: 2px;
          }
          .param-label {
            display: flex;
            align-items: center;
            justify-content: space-between;
          }
          .revert-button {
            line-height: initial !important;
            height: initial !important;
            padding: 10px !important;
            opacity: 0;
            visibility: hidden;
            transition: opacity 0.2s ease-in-out, visibility 0.2s ease-in-out;
          }
          tr:hover .revert-button[modified] {
            opacity: 1;
            visibility: visible;
          }
        </style>
        <table id="grblMetroTable" data-role="table"
          data-table-search-title="Search for Parameters by Name or $-Key"
          data-search-fields="Key, Parameter"
          data-on-draw="onSettingsTableDraw"
          data-on-table-create="onSettingsTableCreate"
          data-cell-wrapper="false"
          class="table compact striped row-hover row-border"
          data-show-rows-steps="false" data-rows="200"
          data-show-pagination="false" data-show-table-info="true"
          data-show-search="true">
          <thead>
            <tr>
              <th style="text-align: left;">Key</th>
              <th style="text-align: left;">Parameter</th>
              <th style="width: 250px; min-width: 240px !important;">Value</th>
              <th style="width: 110px; min-width: 110px !important;">Utility</th>
            </tr>
          </thead>
          <tbody>`;

  editedGrblParams = {};

  const sortedKeys = Object.keys(grblParams).sort((a, b) => {
    return parseInt(a.substr(1)) - parseInt(b.substr(1));
  });
  for (const key of sortedKeys) {
    const key2 = key.substr(1);
    const revertButton = `<button class="button small revert-button" type="button" data-tippy-content="Revert change"` + 
      `onclick="revertGrblSetting('` + key + `')"><i class="fas fa-undo"></i></button>`;
    const setting = grblSettingsTemplate[key2];
    if (setting) {
      const title = setting.description.length > 0 ? `<span class="far fa-question-circle help-icon" data-auto-hide="20000" data-tippy-content="` + setting.description + `"></span>` : ``;
      template += `<tr>
              <td><div style="min-width:36px;">` + key + title + `</div></td>
              <td><div class="param-label">` + setting.title + revertButton + `</div></td>
              <td>` + setting.template + `</td>
              <td>` + setting.utils + `</td>
            </tr>`
    } else {
      template += `
            <tr>
              <td>` + key + `</td>
              <td><div class="param-label"><span class="tally alert">` + key +`</span>`  + revertButton + `</div></td>
              <td><input data-role="input" data-clear-button="false"
                  data-append="?" type="text"
                  value="` + grblParams[key] + `"
                  id="val-` + key2 + `-input"></td>
              <td></td>
            </tr>
            `
    }
  }

  template += `
          </tbody>
        </table>
      </div> <!-- End of grblSettingsTableView -->
      </div>
    </div>
  </nav>
</form>
    `

  settingsFilterIndex = undefined;
  $('#grblconfig').append(template);
  settingsUIConstructed = false;

  $('#grblSettingsTable').on('keyup paste click change', 'input, select', checkifchanged);

  $('#grblSettingsBadge').hide();

  populateRestoreMenu();
}

function revertGrblSetting(key) {
  const j = key.substring(1);
  const input = $('#val-' + j + '-input');
  input.val(grblParams[key]);
  delete editedGrblParams[key];
  if (key == '$3' || key == '$23') {
    updateDirSettingChecks();
  }
  else {
    checkifchanged();
  }
}

function checkifchanged() {
  if (!settingsUIConstructed) return;

  let hasChanged = false;

  for (let key in grblParams) {
    const j = key.substring(1);
    const input = $('#val-' + j + '-input');
    const newVal = input.val();

    if (newVal !== undefined) {
      // Determine if the value should be compared as text or number
      const oldVal = grblParams[key];
      const compareAsNumber = !isNaN(parseFloat(oldVal)) && !isNaN(parseFloat(newVal));

      // Perform appropriate comparison
      if ((compareAsNumber && parseFloat(newVal) !== parseFloat(oldVal)) ||
        (!compareAsNumber && newVal !== oldVal)) {
        hasChanged = true;
        editedGrblParams[key] = newVal;
        input.closest('tr').find('.revert-button').attr('modified', true);

        if (j == 3) { // axes
          const changedBits = parseInt(oldVal)^parseInt(newVal);
          addRemoveClass($('#xdirinvert').parent().children('.app-notification'), 'bd-red', (changedBits&1) != 0);
          addRemoveClass($('#ydirinvert').parent().children('.app-notification'), 'bd-red', (changedBits&2) != 0);
          addRemoveClass($('#zdirinvert').parent().children('.app-notification'), 'bd-red', (changedBits&4) != 0);
          addRemoveClass($('#adirinvert').parent().children('.app-notification'), 'bd-red', (changedBits&8) != 0);
          input.parent().addClass('alert');
        } else if (j == 23) { // home axes
          const changedBits = parseInt(oldVal)^parseInt(newVal);
          addRemoveClass($('#xHomeDir').parent().children('.app-notification'), 'bd-red', (changedBits&1) != 0);
          addRemoveClass($('#yHomeDir').parent().children('.app-notification'), 'bd-red', (changedBits&2) != 0);
          addRemoveClass($('#zHomeDir').parent().children('.app-notification'), 'bd-red', (changedBits&4) != 0);
          addRemoveClass($('#aHomeDir').parent().children('.app-notification'), 'bd-red', (changedBits&8) != 0);
          input.parent().addClass('alert');
        } else if (!input.parent().is('td')) {
          input.parent().addClass('alert');
        } else if (input.is('select')) {
          input.addClass('alert');
        }
      } else {
        input.closest('tr').find('.revert-button').removeAttr('modified');
        delete editedGrblParams[key];
        if (j == 3) {
          $('#xdirinvert').parent().children('.app-notification').removeClass('bd-red');
          $('#ydirinvert').parent().children('.app-notification').removeClass('bd-red');
          $('#zdirinvert').parent().children('.app-notification').removeClass('bd-red');
          $('#adirinvert').parent().children('.app-notification').removeClass('bd-red');
          input.parent().removeClass('alert');
        } else if (j == 23) { // home axes
          $('#xHomeDir').parent().children('.app-notification').removeClass('bd-red');
          $('#yHomeDir').parent().children('.app-notification').removeClass('bd-red');
          $('#zHomeDir').parent().children('.app-notification').removeClass('bd-red');
          $('#aHomeDir').parent().children('.app-notification').removeClass('bd-red');
          input.parent().removeClass('alert');
        } else if (!input.parent().is('td')) {
          input.parent().removeClass('alert');
        } else if (input.is('select')) {
          input.removeClass('alert');
        }
      }
    } else if (Object.hasOwn(editedGrblParams, key)) {
      hasChanged = true;
    }
  }

  if (hasChanged) {
    $('#grblSettingsBadge').fadeIn('slow');
    $('#saveBtn').attr('disabled', false).removeClass('disabled');
    $('#saveBtnIcon').removeClass('fg-gray').addClass('fg-grayBlue');
  } else {
    $('#grblSettingsBadge').fadeOut('slow');
    $('#saveBtn').attr('disabled', true).addClass('disabled');
    $('#saveBtnIcon').removeClass('fg-grayBlue').addClass('fg-gray');
  }
}

function askToResetOnGrblSettingsChange() {
  Metro.dialog.close('#savingGrblSettingsProgress')
  Metro.dialog.create({
    title: "Settings Updated. Reset Grbl?",
    content: "<div>Some changes in the Grbl Settings only take effect after a restart/reset of the controller. Would you like to Reset the controller now?</div>",
    clsDialog: 'dark',
    actions: [{
        caption: "Yes",
        cls: "js-dialog-close success",
        onclick: function() {
          setTimeout(function() {
            socket.emit('resetMachine');
            setTimeout(function() {
              refreshGrblSettings();
            }, 1000); // refresh grbl settings
          }, 800); // reset
        }
      },
      {
        caption: "Later",
        cls: "js-dialog-close",
        onclick: function() {
          refreshGrblSettings();
        }
      }
    ]
  });
  $('#grblSettingsBadge').hide();
}

function refreshGrblSettings() {
  $('#saveBtn').attr('disabled', true).addClass('disabled');
  $('#saveBtnIcon').removeClass('fg-grayBlue').addClass('fg-gray');
  grblParams = {};
  $('#grblconfig').empty();
  $('#grblconfig').append("<center>Please Wait... </center><br><center>Requesting updated parameters from the controller firmware...</center>");
  setTimeout(function() {
    sendGcode(laststatus.machine.firmware.platform == "FluidNC" ? '$$\n$I\n$CD' : '$$\n$I');
    setTimeout(function() {
      grblPopulate();
    }, 500);
  }, 200);
}

// Calc Grbl 1.1 Invert Masks
// Call: calcDecFromMask(true, false, false)
// Return: 1
function calcDecFromMask(x, y, z, a) {
  return (x?1:0) + (y?2:0) + (z?4:0) + (a?8:0);
}

// Calc Grbl 1.1 Invert Masks
// Call: calcMaskFromDec("4")
// Returns: {x: false, y: false, z: true, a:false}
function calcMaskFromDec(dec) {
  const num = parseInt(dec)
  const invertmask = {
    x: (num&1) != 0,
    y: (num&2) != 0,
    z: (num&4) != 0,
    a: (num&8) != 0,
  }
  return invertmask;
}

function changeHomeDirInvert() {
  const xticked = $('#xHomeDir').is(':checked');
  const yticked = $('#yHomeDir').is(':checked');
  const zticked = $('#zHomeDir').is(':checked');
  const aticked = $('#aHomeDir').is(':checked');
  const value = calcDecFromMask(!xticked, !yticked, !zticked, !aticked);
  $('#val-23-input').val(value).trigger('change');
  checkifchanged();
}

function changeDirInvert() {
  const xticked = $('#xdirinvert').is(':checked');
  const yticked = $('#ydirinvert').is(':checked');
  const zticked = $('#zdirinvert').is(':checked');
  const aticked = $('#adirinvert').is(':checked');
  const value = calcDecFromMask(xticked, yticked, zticked, aticked);
  $('#val-3-input').val(value).trigger('change');
  checkifchanged();
}

function updateDirSettingChecks() {
  const dirMask = calcMaskFromDec($('#val-3-input').val());
  $('#xdirinvert:checkbox').prop('checked', dirMask.x);
  $('#ydirinvert:checkbox').prop('checked', dirMask.y);
  $('#zdirinvert:checkbox').prop('checked', dirMask.z);
  $('#adirinvert:checkbox').prop('checked', dirMask.a);

  const homeMask = calcMaskFromDec($('#val-23-input').val());
  $('#xHomeDir:checkbox').prop('checked', !homeMask.x);
  $('#yHomeDir:checkbox').prop('checked', !homeMask.y);
  $('#zHomeDir:checkbox').prop('checked', !homeMask.z);
  $('#aHomeDir:checkbox').prop('checked', !homeMask.a);
  checkifchanged();
}

function clearWCO() {
  Metro.dialog.create({
    title: "Are you sure?",
    content: `
<div>Resetting the Work Coordinate Systems will erase all the coordinate system offsets currently stored in the EEPROM on the controller.<br>
<br>
Would you like to continue?
</div>`,
    clsDialog: 'dark',
    actions: [{
        caption: "Yes",
        cls: "js-dialog-close success",
        onclick: function() {
          sendGcode('$RST=#');
          refreshGrblSettings();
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

function clearSettings() {
  Metro.dialog.create({
    title: "Are you sure?",
    content: `
<div>Resetting the Grbl settings will restore them to the original firmware defaults.<br>
<br>
Keep in mind that there is a difference between "Firmware Defaults" and "Factory Settings".
Often CNC manufacturers use motherboards and firmware from a separate supplier, and then write their own settings to the EEPROM.
Resetting the EEPROM will wipe out the factory settings and revert to the generic firmware defaults.<br>
<br>
Only proceed if you are confident the firmware defaults are meant for your specific machine. You should always save a backup of the current settings first,
in case the defaults don't work out.<br>
<br>
Would you like to continue?
</div>`,
    clsDialog: 'dark',
    actions: [{
        caption: "Yes",
        cls: "js-dialog-close success",
        onclick: function() {
          sendGcode('$RST=$');
          refreshGrblSettings();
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

function clearEEPROM() {
  Metro.dialog.create({
    title: "Are you sure?",
    content: `
<div>Resetting the EEPROM will restore all the Grbl settings to the firmware defaults, zero out all coordinate systems, and clear the $N and $I parameters.<br>
<br>
Keep in mind that there is a difference between "Firmware Defaults" and "Factory Settings".
Often CNC manufacturers use motherboards and firmware from a separate supplier, and then write their own settings to the EEPROM.
Resetting the EEPROM will wipe out the factory settings and revert to the generic firmware defaults.<br>
<br>
Only proceed if you are confident the firmware defaults are meant for your specific machine. You should always save a backup of the current settings first,
in case the defaults don't work out.<br>
<br>
Would you like to continue?
</div>`,
    clsDialog: 'dark',
    actions: [{
        caption: "Yes",
        cls: "js-dialog-close success",
        onclick: function() {
          sendGcode('$RST=*');
          refreshGrblSettings();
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

function updateToolOnSValues() {
  const maxSpeed = parseInt(grblParams.$30);
  $('.ToolOnS1').html((maxSpeed * 0.01).toFixed(0));
  $('.ToolOnS5').html((maxSpeed * 0.05).toFixed(0));
  $('.ToolOnS10').html((maxSpeed * 0.1).toFixed(0));
  $('.ToolOnS25').html((maxSpeed * 0.25).toFixed(0));
  $('.ToolOnS50').html((maxSpeed * 0.5).toFixed(0));
  $('.ToolOnS75').html((maxSpeed * 0.75).toFixed(0));
  $('.ToolOnS100').html(maxSpeed.toFixed(0));

  const laser = parseInt(grblParams.$32) == 1;
  $('.laserMode').toggle(laser);
  $('.spindleMode').toggle(!laser);
}

function getEditorParamValue(key) {
  return Object.hasOwn(editedGrblParams, key) ? editedGrblParams[key] : grblParams[key];
}

function setFluidNcConfig(data) {
  fluidncConfig = data;
  fluidncConfigYaml = YAML.parse(data);
  updateMachineCoordinates();
  updateGotoLimits();
  updateHomeAxes();
  if ($('#fluidnceditor').length > 0) {
    const fluidnceditor = ace.edit("fluidnceditor");
    fluidnceditor.session.setValue(fluidncConfig);
  }
}

function setup_settings_table() {
  for (let key in grblParams) {
    const key2 = key.substr(1);
    $('#val-' + key2 + '-input').val(getEditorParamValue(key));
  }
  settingsUIConstructed = true;

  $('#xdirinvert:checkbox').change(changeDirInvert);
  $('#ydirinvert:checkbox').change(changeDirInvert);
  $('#zdirinvert:checkbox').change(changeDirInvert);
  $('#adirinvert:checkbox').change(changeDirInvert);

  $('#xHomeDir:checkbox').change(changeHomeDirInvert);
  $('#yHomeDir:checkbox').change(changeHomeDirInvert);
  $('#zHomeDir:checkbox').change(changeHomeDirInvert);
  $('#aHomeDir:checkbox').change(changeHomeDirInvert);

  // populate Direction Invert Checkboxes
  updateDirSettingChecks();
  setTimeout(checkifchanged, 0);
}

function toggleModifiedFilter(checked) {
  const table = $('#grblMetroTable').data('table');
  if (checked) {
    settingsFilterIndex = table.addFilter(function(row) { // >$10<
      const key = row[0].match(/\$\d+/);
      return key && Object.hasOwn(editedGrblParams, key[0]);
    }, true);
  } else if (settingsFilterIndex != undefined) {
    table.removeFilter(settingsFilterIndex, true);
    settingsFilterIndex = undefined;
  }
}

function onSettingsTableDraw() {
  setup_settings_table();
}

function onSettingsTableCreate() {
  if (laststatus && laststatus.machine.firmware.platform == "FluidNC") {
    $('#grblSettingsTableView .table-container').append(`
      <h6 class="disabled" style="margin:5px; font-size:1rem;">FluidNC configuration</h6>
      <div id="fluidnceditor" class="bd-openbuilds"></div>`);

    const fluidnceditor = ace.edit("fluidnceditor");
    fluidnceditor.$blockScrolling = Infinity;
    fluidnceditor.setTheme('ace/theme/sqlserver')
    fluidnceditor.session.setMode("ace/mode/yaml");
    fluidnceditor.session.setValue(fluidncConfig);
    fluidnceditor.setReadOnly(true);
  } else {
    // add filter checkbox directly before the search bar
    $('#grblSettingsTableView .table-top').prepend(`
        <input type="checkbox" data-role="switch" data-caption="Show Modified" id="settingsModifiedFilter"
        style="padding-right:10px;" onchange="toggleModifiedFilter(this.checked)"/>`);
  }

  // Fix for a bug in Metro: When the search box loses focus, it gets a change event that refreshes the table after a short delay.
  // This can mess up a settings edit already in progress. The fix is to suppress the change event if the search string hasn't changed.
  const searchInput = $('#grblSettingsTableView .table-search-block input');
  searchInput[0].addEventListener('change', () => {
    const oldString = $('#grblMetroTable').data('table').searchString;
    const newString = searchInput.val().trim().toLowerCase();
    if (oldString == newString) {
      event.stopImmediatePropagation();
    }
  }, true);

  setup_settings_table();
}

// Compute the accurate machine dimensions. Takes into account:
//   * homing enabled or disabled
//   * the homing side for each axis (the homing side may need a pulloff offset)
//      * the pulloff distance can be overriden for special use cases
//   * the "home origin" feature 'Z' - if set, the zero is on the homing side and the pulloff is ignored
//   * the manual homing flag (ignores pulloff for the manually homed axes)
//   * the FluidNC homing settings
// Expects that grblParams and laststatus.machine.firmware.features are up to date
//
// This should be the definitive source of the machine limits info
function computeMachineLimits(pulloffOverride) {
  if (isJogWidget) {
    return pulloffOverride == 1 ? widgetState.limits1 : widgetState.limits;
  }
  let limits = {
    X0: 0,
    Y0: 0,
    Z0: 0,
    minX: 0,
    minY: 0,
    minZ: 0,
    minA: 0,
    maxX: parseFloat(grblParams.$130),
    maxY: parseFloat(grblParams.$131),
    maxZ: parseFloat(grblParams.$132),
    maxA: parseFloat(grblParams.$133),
  };

  const homingMask = calcMaskFromDec(grblParams.$23);
  const sizeX = limits.maxX;
  const sizeY = limits.maxY;
  const sizeZ = limits.maxZ;
  const sizeA = limits.maxA;
  if (fluidncConfigYaml) {
    limits.minX = homingMask.x ? 0 : -sizeX;
    limits.minY = homingMask.y ? 0 : -sizeY;
    limits.minZ = homingMask.z ? 0 : -sizeZ;
    limits.minA = homingMask.a ? 0 : -sizeA;
    if (fluidncConfigYaml.axes) {
      if (fluidncConfigYaml.axes.X?.homing?.mpos_mm !== undefined) {
        limits.minX += fluidncConfigYaml.axes.X.homing.mpos_mm;
      }
      if (fluidncConfigYaml.axes.Y?.homing?.mpos_mm !== undefined) {
        limits.minY += fluidncConfigYaml.axes.Y.homing.mpos_mm;
      }
      if (fluidncConfigYaml.axes.Z?.homing?.mpos_mm !== undefined) {
        limits.minZ += fluidncConfigYaml.axes.Z.homing.mpos_mm;
      }
      if (fluidncConfigYaml.axes.A?.homing?.mpos_mm !== undefined) {
        limits.minA += fluidncConfigYaml.axes.A.homing.mpos_mm;
      }
    }

    limits.maxX = limits.minX + sizeX;
    limits.maxY = limits.minY + sizeY;
    limits.maxZ = limits.minZ + sizeZ;
    limits.maxA = limits.minA + sizeA;
  } else if (laststatus && laststatus.machine.firmware.features.includes('Z')) {
    limits.minX = homingMask.x ? 0 : -sizeX;
    limits.minY = homingMask.y ? 0 : -sizeY;
    limits.minZ = homingMask.z ? 0 : -sizeZ;
    limits.minA = homingMask.a ? 0 : -sizeA;

    limits.maxX = limits.minX + sizeX;
    limits.maxY = limits.minY + sizeY;
    limits.maxZ = limits.minZ + sizeZ;
    limits.maxA = limits.minA + sizeA;
  } else {
    const pulloff = pulloffOverride != undefined ? pulloffOverride : ((grblParams.$27 != undefined) ? parseFloat(grblParams.$27) : 0);
    let pulloffMask = 15;
    if (grblParams.$22 & 32) {
      pulloffMask = 0; // find which axes can be manually homed using settings $44 through $49
      for (let i = 44; i <= 49; i++) {
        const mask = grblParams['$' + i];
        if (mask == undefined)
          break;
        pulloffMask |= parseInt(mask);
      }
    }
    pulloffMask = calcMaskFromDec(pulloffMask);

    if (!homingMask.x && pulloffMask.x) limits.X0 = -pulloff;
    if (!homingMask.y && pulloffMask.y) limits.Y0 = -pulloff;
    if (!homingMask.z && pulloffMask.z) limits.Z0 = -pulloff;
    limits.minX = (homingMask.x &&  pulloffMask.x) ? pulloff-sizeX : -sizeX;
    limits.maxX = (homingMask.x || !pulloffMask.x) ? 0 : -pulloff;
    limits.minY = (homingMask.y &&  pulloffMask.y) ? pulloff-sizeY : -sizeY;
    limits.maxY = (homingMask.y || !pulloffMask.y) ? 0 : -pulloff;
    limits.minZ = (homingMask.z &&  pulloffMask.z) ? pulloff-sizeZ : -sizeZ;
    limits.maxZ = (homingMask.z || !pulloffMask.z) ? 0 : -pulloff;
    limits.minA = -sizeA;
    limits.maxA = 0;
  }
  if (isNaN(limits.minX)) limits.minX = 0;
  if (isNaN(limits.maxX)) limits.maxX = 0;
  if (isNaN(limits.minY)) limits.minY = 0;
  if (isNaN(limits.maxY)) limits.maxY = 0;
  if (isNaN(limits.minZ)) limits.minZ = 0;
  if (isNaN(limits.maxZ)) limits.maxZ = 0;
  if (isNaN(limits.minA)) limits.minA = 0;
  if (isNaN(limits.maxA)) limits.maxA = 0;
  limits.homingMask = homingMask;

  if (rotarySettings.fake) {
    if (rotarySettings.orientation == 'y') {
      limits.minA = limits.minX;
      limits.maxA = limits.maxX;
      limits.minX = 0;
      limits.maxX = 0;
      limits.A0 = limits.X0;
      limits.X0 = 0;
    } else {
      limits.minA = limits.minY;
      limits.maxA = limits.maxY;
      limits.minY = 0;
      limits.maxY = 0;
      limits.A0 = limits.Y0;
      limits.Y0 = 0;
    }
  }

  return limits;
}

function updateGotoLimits() {
  const limits = computeMachineLimits();
  if (!limits) return;
  $('#gotoXMinMpos > a > .coord').html(limits.minX.toFixed(0));
  $('#gotoXMaxMpos > a > .coord').html(limits.maxX.toFixed(0));
  $('#gotoYMinMpos > a > .coord').html(limits.minY.toFixed(0));
  $('#gotoYMaxMpos > a > .coord').html(limits.maxY.toFixed(0));
  $('#gotoZMinMpos > a > .coord').html(limits.minZ.toFixed(0));
  $('#gotoZMaxMpos > a > .coord').html(limits.maxZ.toFixed(0));
  $('#gotoAMinMpos > a > .coord').html(limits.minA.toFixed(0));
  $('#gotoAMaxMpos > a > .coord').html(limits.maxA.toFixed(0));

  addRemoveClass($('#gotoAMinMpos, #gotoAMaxMpos'), 'disabled', parseFloat(grblParams.$133) == 0);

  $('#gotozeroZmPosXYwPos > a > .oord').html(limits.maxZ.toFixed(0));
  const commandXY = "$J=G53 X"+ limits.X0.toFixed(0) +" Y" + limits.Y0.toFixed(0);
  const commandZ = "$J=G53 Z" + limits.Z0.toFixed(0);
  if (limits.homingMask && limits.homingMask.z) {
    $('#gotozeroMPos > a > .gcode').html(commandXY + ", " + commandZ);
  } else {
    $('#gotozeroMPos > a > .gcode').html(commandZ + ", " + commandXY);
  }
}

function updateHomeAxes() {
  if (isJogWidget) return;
  let singleAxis = false;
  if (laststatus) {
    if (laststatus.machine.firmware.platform == "FluidNC") {
      if (fluidncConfigYaml) {
        const homeX = fluidncConfigYaml.axes.X?.homing?.allow_single_axis == true;
        const homeY = fluidncConfigYaml.axes.Y?.homing?.allow_single_axis == true;
        const homeZ = fluidncConfigYaml.axes.Z?.homing?.allow_single_axis == true;
        const homeA = fluidncConfigYaml.axes.A?.homing?.allow_single_axis == true;
        singleAxis = homeX || homeY || homeZ || homeA;

        addRemoveClass('#homeAxisX', 'disabled', !homeX);
        addRemoveClass('#homeAxisY', 'disabled', !homeY);
        addRemoveClass('#homeAxisZ', 'disabled', !homeZ);
        addRemoveClass('#homeAxisA', 'disabled', !homeA);
      }
    } else {
      singleAxis = laststatus.machine.firmware.features.includes('H');
    }
  }
  $('#homeSingleMenu').parent().toggle(singleAxis);
}
