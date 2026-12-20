"use strict";

var downloadDialog;

function getReleaseStats() {
  const url = "https://api.github.com/repos/ivomirb/GrooveControl/releases/latest";
  $.getJSON(url, function(data) {

    let downloadCount = 0;
    for (const asset of data.assets) {
      let name = asset.name.toLowerCase();
      if (name.endsWith(".exe")) {
        downloadCount = downloadCount + asset.download_count;
      }
      else if (name.endsWith(".dmg")) {
        downloadCount = downloadCount + asset.download_count;
      }
      else if (name.endsWith(".zip")) {
        downloadCount = downloadCount + asset.download_count;
      }
      else if (name.endsWith(".deb")) {
        downloadCount = downloadCount + asset.download_count;
      }
      else if (name.endsWith(".appimage")) {
        downloadCount = downloadCount + asset.download_count;
      }
    }

    $('#releaseStats').html("The latest version has already been downloaded " + downloadCount +
      " times since its release on " + new Date(data.published_at).toLocaleDateString() + ".");
  });
}

function setChangelog(changelogText) {
  let closeUl = false;
  let firstLine = false;
  let template = "";
  for (let line of changelogText.split('\n')) {
    if (line[0] == '*') {
      if (!closeUl) {
        template += firstLine ? '<ul style="padding-bottom:4px; padding-left:6px; margin:0px;">\n' : '<ul style="padding-top:4px; padding-bottom:4px; padding-left:6px; margin:0px;">\n';
        closeUl = true;
      }
      firstLine = false;
      line = line.substr(1);
      let colon = line.indexOf(':');
      if (colon >= 0 && colon < 20) {
        line = "<b>" + escapeHTML(line.slice(0, colon + 1)) + "</b>" + escapeHTML(line.slice(colon + 1));
      }
      else {
        line = escapeHTML(line);
      }
      template += '<li>' + line + '</li>\n';
      continue;
    }

    if (closeUl) {
      template += '</ul>\n';
      closeUl = false;
    }

    if (line[0] == 'v') {
      template += '<b style="line-height:2rem;">' + line + '</b><br>\n';
      firstLine = true;
    }
    else if (line.length > 0) {
      template += line + '<br>\n';
      firstLine = false;
    }
  }
  if (!closeUl) {
    template += '<ul><br>\n';
  }

  $('#changelog').html(template);
}

function downloadAndInstall() {
  let template = `
  <div class="dialog-content">
    <div id="downloadProgress" data-role="progress" data-value="0"></div>
    <span id="downloadErrorMsg"></span>
  </div>`;

  downloadDialog = metroTopDialog({
    title: "Download Update",
    content: template,
    width: 600,
    clsDialog: 'dark',
    onClose: function () {
      downloadDialog = undefined;
    },
    actions: [{
        caption: "Cancel",
        cls: "js-dialog-close",
        onclick: function() {
          socket.emit('cancelUpdate');
        }
      }
    ]
  });

  socket.emit('downloadAndInstall');
}

function onUpdateAvailable(info) {
  if (getSettingString('skipVersion', "") == info.version) {
    const icon = '';
    const source = "autoupdate";
    const string = "Ignoring update to version " + info.version + " because of a request to skip it.";
    const printLogCls = "fg-darkRed";
    printLogModern(icon, source, string, printLogCls);
    return;
  }

  if (laststatus.comms.connectionStatus > 2 || continuousJogRunning) {
    const icon = '';
    const source = "autoupdate";
    const string = "Ignoring update to version " + info.version + " because the machine is busy.";
    const printLogCls = "fg-darkRed";
    printLogModern(icon, source, string, printLogCls);
    return; // for the unlikely event that the user manages to connect to a controller and starts using it
  }

  let template = `
  <div class="dialog-content">
    A new version ` + info.version + ` of Groove Control is available for download.<br>
    <h6>What's new since v` + laststatus.driver.version + `</h6>
    <div class="text-small bd-openbuilds" style="max-height:300px; overflow-y:auto; padding:2px 10px; border:solid 1px;">
    <style>p { margin-top: 5px; }</style>
    `;

  for (const note of info.releaseNotes) {
    template += `<b> v` + note.version + `</b><div style="padding-left:10px">`;
    template += note.note;
    template += `</div>`;
  }

  template += `
    </div>
    <br><i><span id="releaseStats"></span></i>
  </div>`;

  Metro.dialog.create({
    title: "Update Available",
    content: template,
    width: 600,
    clsDialog: 'dark',
    actions: [{
        caption: info.canInstall ? "Download and Install" : "Download",
        cls: "js-dialog-close success",
        onclick: function() {
          if (info.canInstall) {
            downloadAndInstall();
          }
          else {
            socket.emit('openExternalLink', 'latest');
          }
        }
      },
      {
        caption: "Skip this version",
        cls: "js-dialog-close",
        onclick: function() {
          setSettingString('skipVersion', info.version);
        }
      },
      {
        caption: "Ask Next Time",
        cls: "js-dialog-close",
        onclick: function() {}
      }
    ]
  });

  getReleaseStats();
}

function updatesFirstStatus(status) {
  socket.on('update-error', function(data) {
    const icon = '';
    const source = data.command;
    const string = data.response.split('\n')[0].replace(", raw info: {", "");
    const printLogCls = "fg-darkGreen";
    printLogModern(icon, source, string, printLogCls);
    if (downloadDialog) {
      $('#downloadErrorMsg').html(escapeHTML(string));
      downloadDialog.find('.js-dialog-close:not(.closer)').addClass('alert').html("Close");
    }
  });

  socket.on('update-available', onUpdateAvailable);
  // eslint-disable-next-line no-warning-comments
//  onUpdateAvailable({version:'2.0.0', releaseNotes:[{version:'2.0.0', note:"alabala"}]}); // for testing

  socket.on('download-progress', function(data) {
    if (data >= 0) {
      $('#downloadProgress').data('progress').val(data);
    }
    else {
      const icon = '';
      const source = "autoupdate";
      const string = "The download was canceled.";
      const printLogCls = "fg-darkRed";
      printLogModern(icon, source, string, printLogCls);
    }
  });

  if (!status.misc.enableUpdates) {
    const icon = '';
    const source = "autoupdate";
    const string = "The check for software updates is disabled.";
    const printLogCls = "fg-darkRed";
    printLogModern(icon, source, string, printLogCls);
  }
}
