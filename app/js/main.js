"use strict";

const APP_NAME = "Groove Control";
const APP_VERSION = 1002.000; // 1.2.0 (convenient way to represent the version as a number)

var currentGcode = ""; // this should always match what is in the 3d view, but the editor contents may be different
var serverGcode = undefined;
var serverGcodeCrc = undefined;
var loadedFileName = ""; // name for the contents of the editor, usually the last loaded file
var editor;
var useEditor = true; // if false, currentGcode is used instead of the contents of the editor
var isJogWidget = false;
var syncEditorLineFlag = true;
var jobStarting = false;
var grooveEvents;

// Disable global Right-click menu, so we can implement UI right click menus
document.addEventListener('contextmenu', function(e) {
  e.preventDefault();
}, false);

function setWindowTitle(status) {
  let string = "";

  status = status || laststatus;
  if (status) {
    string += " v" + status.driver.version;
  }

  document.title = APP_NAME + string;

  if (loadedFileName.length > 0) {
    string += " / " + escapeHTML(loadedFileName);
  }

  if (status && status.comms.interfaces.activePort) {
    string += " / connected to " + status.comms.interfaces.activePort;
  }

  $('#windowtitle').html(string);
}

function resetSplash() {
  $('#logosplash').hide();
}

function animateSplash() {
  $('#logosplash').fadeIn(100);
  setTimeout(function() {
    $('#splash').fadeOut(500);
  }, 1500);

  const splashSvg = document.getElementById('logosplash');
  splashSvg.querySelector("#animation1").beginElement();
  splashSvg.querySelector("#animation2").beginElement();
}

async function initSplash() {
  const svgImage = await fetch('./img/groove-control-logo_anim.svg');
  const svgSrc = await svgImage.text();
  $('#logosplash').html(svgSrc);
  animateSplash();
}

$(document).ready(function() {
  if (isJogWidget) {
    jogDocReady();
    widgetDocReady();
  }
  else {
    grooveEvents = new Emitter();
//grooveEvents.on('job', (x) => console.log("JOB EVENT", x.event, x.reason));

    resetSplash();
    initSplash();

    initTippy(); // go first to set the tippy defaults
    init3D();

    jogDocReady();
    actionsDocReady();
    macrosDocReady();
    servoDocReady();
    themeDocReady();
    jobStatsDocReady();
    probeDocReady();
    heightmapDocReady();

    $('#command').inputHistory({
      enter: function() {
        $('#sendCommand').click();
      }
    });

    $('form').submit(function() {
      return false;
    });

    $(document).on('copy', function (event) {
      if ($('#console')[0].contains(event.target)) {
        // remove extra new lines when copying text from the console
        event.originalEvent.clipboardData.setData('text/plain', document.getSelection().toString().replaceAll('\n\n', '\n'));
        event.preventDefault();
      }
    });

    editor = ace.edit("editor");
    editor.$blockScrolling = Infinity;
    editor.session.setMode("ace/mode/cncpro");
    editor.setTheme('ace/theme/sqlserver')
    editor.setAutoScrollEditorIntoView(true);
    editor.session.setValue('; No G-code yet - please Load a G-code file from the Open G-code button');
    editor.setShowPrintMargin(false);
    $('#editor').addClass('editorEnabled');
    $('#previewGcode').toggle(webgl && !disable3Dgcodepreview);

    // The editor doesn't update when its text changes, unless it is visible.
    // The observer forces an update when the editor becomes visible.
    const observer = new ResizeObserver(() => { editor.resize(); });
    observer.observe(document.getElementById('editor'));

    editor.container.addEventListener('contextmenu', function(e) {
      $('#editorContextMenu').css({
        left: e.pageX,
        top: e.pageY
      }).data('dropdown').close(true);
      $('#editorContextToggle').click();

      $('.linenumber').html((editor.getSelectionRange().start.row + 1));
    }, false);

    if (!webgl) {
      deleteContentTab('gcodeviewertab');
      activateContentTab('consoletab');
    }

    syncEditorLineFlag = getSettingBool('syncEditorLine', true);
    $('#syncEditorLineOn').toggle(syncEditorLineFlag);
    $('#syncEditorLineOff').toggle(!syncEditorLineFlag);

    uiDocReady();
  }

  initSocket();

  if (isJogWidget) {
    widgetSocketReady();
  } else {
    settingsSocketReady();
    socket.emit('docReady', onAppDocReady);
  }
});

function toggleSyncLine() {
  syncEditorLineFlag = !syncEditorLineFlag;
  setSettingBool('syncEditorLine', syncEditorLineFlag);
  $('#syncEditorLineOn').toggle(syncEditorLineFlag);
  $('#syncEditorLineOff').toggle(!syncEditorLineFlag);
}

function syncEditorLine(line) { // line is 1-based
  if (editor && useEditor && syncEditorLineFlag) {
    editor.gotoLine(line);
  }
}

var reloadHandlers = [];

// Register a handler to be called on reload (from F5 or a change to some settings)
// The handler can return a timeout value in ms to delay the reload
function addReloadHandler(handler) {
  removeReloadHandler(handler);
  reloadHandlers.push(handler);
}

function removeReloadHandler(handler) {
  let index = reloadHandlers.indexOf(handler);
  if (index >= 0) {
    reloadHandlers.splice(index, 1);
  }
}

function reloadPage() {
  let timeout = 0;
  for (const handler of reloadHandlers) {
    let t = handler();
    if (t && t > timeout) {
      timeout = t;
    }
  }

  if (timeout > 0) {
    setTimeout(() => { location.reload(); }, timeout);
  } else {
    location.reload();
  }
}

function onAppDocReady(data) {
  onGrbl(data.firmware);
  if (data.gcode) {
    onGcodeUpload(data.gcode, data.gcodeCrc, data.filename);
  }
  onRecentFiles(data.recentFiles);
  onSysInfo(data.sysInfo);

  $('#disableAutoStartTick').toggle(data.platform == 'win32' || data.platform == 'linux');
  if (editor) {
    editor.session.setNewLineMode(data.platform == 'win32' ? "windows" : "unix");
  }

  if (data.platform == 'linux') {
    $('#disableAutoStartLabel').html("Disable Tray Icon"); // no autostart on linux
  }

  setChangelog(data.changelogText);

  if (localStorage.getItem('previousVersion')) {
    let version = getSettingNumber('previousVersion', 0);
    if (APP_VERSION > version) {
      // new version detected, show critical what's new info
    }
  }
  setSettingNumber('previousVersion', APP_VERSION.toFixed(3));
}

function onFirstStatus(status) {
  if (!isJogWidget) {
    const version = status.driver.version.split('.', 3).map((x) => parseInt(x));
    if (version[0]*1000000 + version[1]*1000 + version[2] != Math.round(APP_VERSION*1000)) {
      throw APP_NAME + ": APP_VERSION needs to be updated to " + (((version[0]*1000000 + version[1]*1000 + version[2])/1000).toFixed(3));
    }

    updatesFirstStatus(status);
  }
}

function runJobFileNoWarnings() {
  if (jobStarting) return;
  simstop();
  const gcode = useEditor ? editor.getValue() : currentGcode;
  if (!gcodeWorker && gcodeObject && gcodeObject.userData.gcode != gcode) {
    parseGcodeInWebWorker(gcode);
  }
  jobStarting = true;
  updateWidgetState({jobStarting: jobStarting});
  grooveEvents.emit('job', {event: 'starting'});
  $('#runBtn').attr('disabled', true);
  finishProcessingGcode(gcode)
    .then(sendJobFile)
    .catch((reason) => {
      jobStarting = false;
      updateWidgetState({jobStarting: jobStarting});
      grooveEvents.emit('job', {event: 'startAborted', reason: reason.toString()});
    });
}

function runJobFile(userData) {
  if (jobStarting) return;
  simstop();
  const gcode = useEditor ? editor.getValue() : currentGcode;
  if (!gcodeWorker && (!gcodeObject || gcodeObject.userData.gcode != gcode)) {
    parseGcodeInWebWorker(gcode);
  }
  jobStarting = true;
  updateWidgetState({jobStarting: jobStarting});
  grooveEvents.emit('job', {event: 'starting'});
  $('#runBtn').attr('disabled', true);
  finishProcessingGcode({gcode: gcode, userData: userData})
    .then(jobNeedsHoming)
    .then(jobExceedsLimits)
    .then(sendJobFile)
    .catch((reason) => {
      jobStarting = false;
      updateWidgetState({jobStarting: jobStarting});
      grooveEvents.emit('job', {event: 'startAborted', reason: reason.toString()});
    });
}

function finishProcessingGcode(jobData) {
  return new Promise(function(resolve, reject) {
    if (!gcodeWorker) {
      resolve(jobData);
      return;
    } else if (gcodeWorkerCallback) {
      reject("gcodeWorkerCallback already active");
      return;
    } else {
      let dialog;
      let dialogTime = Date.now();
      gcodeWorkerCallback = function(data) {
        if (data.success === true) {
          gcodeWorkerCallback = undefined;
          if (dialog) {
            setTimeout(function() {
              Metro.dialog.close(dialog);
              resolve(jobData);
            }, Math.max(dialogTime + 1000 - Date.now(), 0)); // delay closing the dialog to avoid flickering
          } else {
            resolve(jobData);
          }
          return;
        }
        if (data.success === false) {
          gcodeWorkerCallback = undefined;
          if (dialog) {
            setTimeout(function() {
              Metro.dialog.close(dialog);
              reject("load failed");
            }, Math.max(dialogTime + 1000 - Date.now(), 0)); // delay closing the dialog to avoid flickering
          } else {
            reject("load failed");
          }
          return;
        }
        if (dialog) {
          $('#gcodeProgress').data('progress').val(data.progress);
        }
      }

      setTimeout(function() {
        if (!gcodeWorkerCallback) return;
        dialog = Metro.dialog.create({
          title: "Preparing Job",
          content: `<div class="dialog-content">
  Please wait while the G-code is being processed...
  <div id="gcodeProgress" data-role="progress" data-value="0"></div>
  <span id="downloadErrorMsg"></span>
</div>`,
          width: 500,
          clsDialog: 'dark',
          actions: [{
              caption: "Abort",
              cls: "js-dialog-close warning",
              onclick: function() {
                gcodeWorkerCallback = undefined;
                reject("job aborted");
              }
            }
          ]
        });
      }, 1000); // delay opening the dialog to avoid flickering
    }
  });
}

function jobNeedsHoming(jobData) {
  return new Promise(function(resolve, reject) {
    if (laststatus.machine.modals.homedRecently || disabledWarnings.jobNeedsHoming) {
      resolve(jobData);
      return;
    }
    if (!gcodeObject) {
      reject("gcodeObject is not set");
      return;
    }

    let command;
    if (gcodeObject.userData.flags.g28) {
      command = "G28";
    } else if (gcodeObject.userData.flags.g30) {
      command = "G30";
    } else if (gcodeObject.userData.flags.g53) {
      command = "G53";
    } else {
      resolve(jobData);
      return;
    }

    if (jobData.userData?.jobWarningDialog) {
      if (jobData.userData.jobWarningDialog('homing' + command, () => resolve(jobData), () => reject("job aborted"))) {
        return;
      }
    }
    Metro.dialog.create({
      clsDialog: 'dark',
      title: "<i class='fas fa-exclamation-triangle'></i> Job uses Machine Coordinates",
      content: `<i class='fas fa-exclamation-triangle fg-darkRed'></i> Alert: The job you are about to run contains a ` + command + ` command, which uses machine coordinates and requires homing.<br><br>` +
        `The homing state of the machine cannot be determined at the moment.<br>` +
        `Please make sure to home the machine to establish the Machine Coordinate (G53) System and prevent crashes.<br><br>` +
        `<input id="disableJobHomeCheck" type="checkbox" data-role="checkbox" data-style="2" data-caption="Don't show this again"/>`,
      actions: [{
        caption: "Run Job Anyway",
        cls: "js-dialog-close warning",
        onclick: function() {
          if ($('#disableJobHomeCheck').prop('checked')) {
            disableWarning("jobNeedsHoming");
          }
          resolve(jobData);
          return;
        }
      },
      {
        caption: "Abort",
        cls: "js-dialog-close",
        onclick: function() {
          if ($('#disableJobHomeCheck').prop('checked')) {
            disableWarning("jobNeedsHoming");
          }
          reject("job aborted");
          return;
        }
      }]
    });
  });
}

function jobExceedsLimits(jobData) {
  return new Promise(function(resolve, reject) {
    if (disabledWarnings.jobExceedsLimits) {
      resolve(jobData);
      return;
    }
    if (!gcodeObject) {
      reject("gcodeObject is not set");
      return;
    }

    const limits = computeMachineLimits(0);
    const offset = laststatus.machine.position.offset;
    const bbox = gcodeObject.userData.bbox;

    const minX = bbox.min.x + offset.x;
    const maxX = bbox.max.x + offset.x;
    const validX = minX >= limits.minX && maxX <= limits.maxX;

    const minY = bbox.min.y + offset.y;
    const maxY = bbox.max.y + offset.y;
    const validY = minY >= limits.minY && maxY <= limits.maxY;

    const minZ = bbox.min.z + offset.z;
    const maxZ = bbox.max.z + offset.z;
    const validZ = minZ >= limits.minZ && maxZ <= limits.maxZ;

    const minA = bbox.min.a + offset.a;
    const maxA = bbox.max.a + offset.a;
    const validA = !gcodeObject.userData.flags.a || (minA >= limits.minA && maxA <= limits.maxA);

    if (validX && validY && validZ && validA) {
      resolve(jobData);
      return;
    }

    if (jobData.userData?.jobWarningDialog) {
      let tag = 'limits';
      if (!validX) tag += 'X';
      if (!validY) tag += 'Y';
      if (!validZ) tag += 'Z';
      if (!validA) tag += 'A';
      if (jobData.userData.jobWarningDialog(tag, () => resolve(jobData), () => reject("job aborted"))) {
        return;
      }
    }

    let content = `<i class='fas fa-exclamation-triangle fg-darkRed'></i> Alert: The job you are about to run may exceed the machine limits.<br>`;
    if (!laststatus.machine.modals.homedRecently) {
      content += "This is only relevant when the machine is homed. The homing state of the machine cannot be determined at the moment.<br><br>";
    } else {
      content += "<br>";
    }

    content += `<span class="fg-red" style="font-weight:900;padding-right:5px;">X:</span> Job range [` + minX.toFixed(2) + `, ` + maxX.toFixed(2) + `], Machine limits [` + limits.minX.toFixed(2) + `, ` + limits.maxX.toFixed(2) + `] <span style="padding-left:10px">`;
    content += (validX ? `<i class="fas fa-check fg-darkGreen"/>` : `<i class="fas fa-times fg-darkRed"/>`) + `</span><br>`;

    content += `<span class="fg-green" style="font-weight:900;padding-right:5px;">Y:</span> Job range [` + minY.toFixed(2) + `, ` + maxY.toFixed(2) + `], Machine limits [` + limits.minY.toFixed(2) + `, ` + limits.maxY.toFixed(2) + `] <span style="padding-left:10px">`;
    content += (validY ? `<i class="fas fa-check fg-darkGreen"/>` : `<i class="fas fa-times fg-darkRed"/>`) + `</span><br>`;

    content += `<span class="fg-blue" style="font-weight:900;padding-right:5px;">Z:</span> Job range [` + minZ.toFixed(2) + `, ` + maxZ.toFixed(2) + `], Machine limits [` + limits.minZ.toFixed(2) + `, ` + limits.maxZ.toFixed(2) + `] <span style="padding-left:10px">`;
    content += (validZ ? `<i class="fas fa-check fg-darkGreen"/>` : `<i class="fas fa-times fg-darkRed"/>`) + `</span><br>`;

    if (gcodeObject.userData.flags.a) {
      content += `<span class="fg-orange" style="font-weight:900;padding-right:5px;">A:</span> Job range [` + minA.toFixed(2) + `, ` + maxA.toFixed(2) + `], Machine limits [` + limits.minA.toFixed(2) +  `,` + limits.maxA.toFixed(2) + `] <span style="padding-left:10px">`;
      content += (validA ? `<i class="fas fa-check fg-darkGreen"/>` : `<i class="fas fa-times fg-darkRed"/>`) + `</span><br>`;
    }

    content += `<br><input id="disableJobHomeCheck" type="checkbox" data-role="checkbox" data-style="2" data-caption="Don't show this again"/>`;

    Metro.dialog.create({
      clsDialog: 'dark',
      title: "<i class='fas fa-exclamation-triangle'></i> Job exceeds machine limits",
      content: content,
      width: 600,
      actions: [{
        caption: "Run Job Anyway",
        cls: "js-dialog-close warning",
        onclick: function() {
          if ($('#disableJobHomeCheck').prop('checked')) {
            disableWarning("jobExceedsLimits");
          }
          resolve(jobData);
          return;
        }
      },
      {
        caption: "Abort",
        cls: "js-dialog-close",
        onclick: function() {
          if ($('#disableJobHomeCheck').prop('checked')) {
            disableWarning("jobExceedsLimits");
          }
          reject("job aborted");
          return;
        }
      }]
    });
  });
}

function sendJobFile(jobData) {
  return new Promise(function(resolve, reject) {
    sendJobFileInternal(jobData, resolve, reject);
  });
}

function sendJobFileInternal(jobData, resolve, reject) {
  const gcode = jobData.gcode;
  if (gcode == serverGcode && serverGcodeCrc != undefined) {
    // skip the POST request if the crc matches what the server already has
    socket.emit('runJobCrc', {crc: serverGcodeCrc}, function(crcMatch, jobResult) {
      if (crcMatch) {
        if (jobResult !== true) {
          reject(jobResult);
          return;
        }
        runJobFileFinalize();
        resolve();
      } else {
        // this shouldn't happen if we track the server gcode correctly, but just in case if the crc goes out of sync, clear the state and try again
        serverGcode = undefined;
        serverGcodeCrc = undefined;
        sendJobFileInternal(jobData, resolve, reject);
      }
    });
  } else {
    const formData = new FormData();
    const blob = new Blob([gcode], {
      type: 'text/plain'
    });

    const fileOfBlob = new File([blob], 'upload.gcode');
    formData.append("file", fileOfBlob);
    const xhr = new XMLHttpRequest();

    xhr.open('POST', serverURL + "/runjob", true);
    xhr.responseType = 'json';
    xhr.onload = function() {
      if (!xhr.response) {
        reject("post failed");
        return;
      }
      if (!xhr.response.started) {
        reject(xhr.response.err);
        return;
      }
      serverGcode = gcode;
      serverGcodeCrc = xhr.response.crc;
      runJobFileFinalize();
      resolve();
    };
    xhr.send(formData);
  }
}

function runJobFileFinalize() {
  if (useEditor) {
    printLog(`<span class="fg-darkRed">[ G-code parser ]</span><span class='fg-darkGray'> G-code File (from gcode editor) sent to backend </span>`);
  } else {
    printLog(`<span class="fg-darkRed">[ G-code parser ]</span><span class='fg-darkGray'> G-code File (from memory) sent to backend </span>`);
  }

  grooveEvents.emit('job', {event: 'started'});
  captureWcsHistory("", "", true);
  setTimeout(() => {
    jobStarting = false;
    updateWidgetState({jobStarting: jobStarting});
  }, 500);
}

function loadJobFile() {
  socket.emit('openFile');
}

function reloadJobFile(filePath) {
  socket.emit('reopenFile', filePath);
}

function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')));
  } catch {
    return false;
  }
}

function isWebGL2Available() {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && canvas.getContext('webgl2'));
  } catch {
    return false;
  }

}

function getWebGLErrorMessage() {
  if (window.WebGLRenderingContext) {
    return 'Your graphics card does not seem to support WebGL: See https://wikis.khronos.org/webgl/Main_Page to learn more';
  } else {
    return 'Your browser does not seem to support WebGL: See https://wikis.khronos.org/webgl/Main_Page to learn more';
  }
}

const webgl = (function() {
  if (disable3Dviewer) {
    return false;
  } else if (screen.availHeight < 650) {
    // On screens thats not tall enough, disable 3D view - it just doesn't fit
    return false;
  } else {
    try {
      if (isWebGLAvailable() || isWebGL2Available()) {
        return true
      };
    } catch {
      return false;
    }
  }

})();

function previewGcode() {
  parseGcodeInWebWorker(editor.getValue());
}

function saveGcode() {
  const saveFileParams = {
    id: "gcode",
    title: "Save G-code",
    filters: [
      {name: "G-code files", extensions: ["gcode", "gc", "tap", "nc", "cnc"]},
      {name: "All files", extensions: ["*"]},
    ],
    fileName: loadedFileName,
    updateLastFilePath: true,
  };

  socket.emit('saveFileDialog', saveFileParams, (filePath) => {
  const blob = new Blob([editor.getValue()], {
      type: 'text/plain'
    });
    saveBlobToDisk(blob, filePath, saveFileParams).then((err) => {
      if (!err) {
        loadedFileName = filePath.split(/[/\\]/).at(-1);
        setWindowTitle();
      }
    });
  });
}

function clearGcode() {
  editor.execCommand('selectall');
  editor.execCommand('del');
  currentGcode = "";
  parseGcodeInWebWorker("");
  loadedFileName = "";
  useEditor = true;
  enableViaClass('.editorEnabled', true);
  setWindowTitle();
}

function saveBlobToDisk(blob, filePath, params) {
  const formData = new FormData();
  const fileOfBlob = new File([blob], filePath);
  formData.append("showErrorDlg", params.showErrorDlg ? "true" : "false");
  formData.append("updateLastFilePath", params.updateLastFilePath ? "true" : "false");
  formData.append("file", fileOfBlob);
  const xhr = new XMLHttpRequest();
  let promise = new Promise((resolve) => {
    xhr.onload = function() {
      resolve(xhr.response);
    };
  });
  xhr.open('POST', serverURL + "/saveFile", true);
  xhr.send(formData);

  return promise;
}

// params could be a suggested file name
// or params could be an object with optional fields
//   * id - dialog id, used to persist the default folder
//   * title - the dialog title
//   * filters - FileFilter[]
//   * fileName - a suggested file name
function invokeSaveAsDialogNew(blob, params) {
  if (!params) {
    params = {};
  } else if (typeof params == "string") {
    params = {
      fileName: params,
    };
  }

  socket.emit('saveFileDialog', params, (filePath) => {
    saveBlobToDisk(blob, filePath, params);
  });
}

// params is an object with the following fields (all optional)
//   * id - dialog id, used to persist the default folder
//   * title - the dialog title
//   * filters - FileFilter[]
//   * fileName - a suggested file name
function invokeOpenDialog(params) {
  return new Promise((resolve) => {
    socket.emit('openFileDialog', params, (filePath) => {
      resolve(filePath);
    });
  });
}

function invokeOpenDialogReadFile(params) {
  return new Promise((resolve) => {
    socket.emit('openFileDialog', params, (filePath) => {
      if (params.showErrorDlg) {
        socket.emit('readTextFile', filePath, params, (data) => {
          resolve({filePath, data});
        });
      } else {
        socket.emit('readTextFile', filePath, params, (err, data) => {
          resolve({err, filePath, data});
        });
      }
    });
  });
}

// This is unused, but preserved in case an old macro needs it
function invokeSaveAsDialog(file, fileName) {
  if (!file) {
    throw 'Blob object is required.';
  }

  if (!file.type) {
    file.type = 'text/plain';
  }

  let fileExtension = file.type.split('/')[1];

  if (fileName && fileName.includes('.')) {
    var splitted = fileName.split('.');
    fileName = splitted[0];
    fileExtension = splitted[1];
  }

  const fileFullName = (fileName || (Math.round(Math.random() * 9999999999) + 888888888)) + '.' + fileExtension;

  if (typeof navigator.msSaveOrOpenBlob !== 'undefined') {
    return navigator.msSaveOrOpenBlob(file, fileFullName);
  } else if (typeof navigator.msSaveBlob !== 'undefined') {
    return navigator.msSaveBlob(file, fileFullName);
  }

  const hyperlink = document.createElement('a');
  hyperlink.href = URL.createObjectURL(file);
  // hyperlink.target = '_blank';
  hyperlink.download = fileFullName;

  if (navigator.mozGetUserMedia) {
    hyperlink.onclick = function() {
      (document.body || document.documentElement).removeChild(hyperlink);
    };
    (document.body || document.documentElement).appendChild(hyperlink);
  }

  const evt = new MouseEvent('click', {
    view: window,
    bubbles: true,
    cancelable: true
  });

  hyperlink.dispatchEvent(evt);

  if (!navigator.mozGetUserMedia) {
    URL.revokeObjectURL(hyperlink.href);
  }
}

Date.prototype.yyyymmdd = function() {
  const yyyy = this.getFullYear();
  const mm = this.getMonth() + 1; // getMonth() is zero-based
  const dd = this.getDate();

  return yyyy + "-" + (mm < 10 ? '0' : '') + mm + "-" + (dd < 10 ? '0' : '') + dd;
};

function toTitleCase(str) {
  return str.replace(/(?:^|\s)\w/g, function(match) {
    return match.toUpperCase();
  });
}
