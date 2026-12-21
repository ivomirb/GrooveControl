!include nsDialogs.nsh
!include FileAssociation.nsh

# This replaces the licensePage with the newer version from https://github.com/electron-userland/electron-builder/pull/10377
# It avoids the duplicate EULA page after the elevation prompt.
# There is no new release of electron-builder since the fix was implemented, so here I am adding it manually.
# It can be removed once there is a new release of electron-builder.
!macro licensePage
  # Skip only a license accepted in the outer instance, not an .onInit elevation.
  # Back must still reach it, otherwise NSIS closes the installer when all earlier pages are skipped.
  Var isLicensePageSkippedInInnerInstance
  Var isAssistedLicenseAccepted

  Function assistedLicensePagePre
    !ifdef MUI_PAGE_CUSTOMFUNCTION_PRE
      Call "${MUI_PAGE_CUSTOMFUNCTION_PRE}"
      !undef MUI_PAGE_CUSTOMFUNCTION_PRE
    !endif

    ${if} ${UAC_IsInnerInstance}
    ${andIf} $isLicensePageSkippedInInnerInstance != "1"
      !insertmacro UAC_AsUser_GetGlobalVar $isAssistedLicenseAccepted
      ${if} $isAssistedLicenseAccepted == "1"
        StrCpy $isLicensePageSkippedInInnerInstance "1"
        Abort
      ${endif}
    ${endif}
  FunctionEnd

  Function assistedLicensePageLeave
    !ifdef MUI_PAGE_CUSTOMFUNCTION_LEAVE
      Call "${MUI_PAGE_CUSTOMFUNCTION_LEAVE}"
      !undef MUI_PAGE_CUSTOMFUNCTION_LEAVE
    !endif
    ${ifNot} ${UAC_IsInnerInstance}
      StrCpy $isAssistedLicenseAccepted "1"
    ${endif}
  FunctionEnd

  !ifdef MUI_PAGE_CUSTOMFUNCTION_PRE
    !undef MUI_PAGE_CUSTOMFUNCTION_PRE
  !endif
  !define MUI_PAGE_CUSTOMFUNCTION_PRE assistedLicensePagePre

  !ifdef MUI_PAGE_CUSTOMFUNCTION_LEAVE
    !undef MUI_PAGE_CUSTOMFUNCTION_LEAVE
  !endif
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE assistedLicensePageLeave

  !insertmacro MUI_PAGE_LICENSE "${PROJECT_DIR}\build\license.txt"
!macroend


# Add checkbox to make the file assiciations optional
!macro customPageAfterChangeDir
  Var GcCheckbox
  Var GcCheckbox_State

  Function customShowPage
    ; 1. Create the dialog layout frame
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "Additional Options" "Choose optional settings for your installation."

    ${NSD_CreateLabel} 0 0 100% 12u "Select the file extensions to associate with Groove Control"
    Pop $0

    ${NSD_CreateCheckbox} 5 15u 100% 10u "G-code files (*.nc, *.gc, *.gcode, *.tap, *.cnc)"
    Pop $GcCheckbox

    ${If} $GcCheckbox_State == ""
      StrCpy $GcCheckbox_State ${BST_CHECKED}
    ${EndIf}

    ${NSD_SetState} $GcCheckbox $GcCheckbox_State
    nsDialogs::Show
  FunctionEnd

  Function customLeavePage
    ${NSD_GetState} $GcCheckbox $GcCheckbox_State
  FunctionEnd

  Page custom customShowPage customLeavePage
!macroend

!macro customInstall
  ${If} $GcCheckbox_State == ${BST_CHECKED}
    !insertmacro APP_ASSOCIATE "gcode" "G-code File" "G-code File" "$appExe,0" "Open with GrooveControl" "$appExe $\"%1$\""
    !insertmacro APP_ASSOCIATE "gc" "G-code File" "G-code File" "$appExe,0" "Open with GrooveControl" "$appExe $\"%1$\""
    !insertmacro APP_ASSOCIATE "tap" "G-code File" "G-code File" "$appExe,0" "Open with GrooveControl" "$appExe $\"%1$\""
    !insertmacro APP_ASSOCIATE "nc" "G-code File" "G-code File" "$appExe,0" "Open with GrooveControl" "$appExe $\"%1$\""
    !insertmacro APP_ASSOCIATE "cnc" "G-code File" "G-code File" "$appExe,0" "Open with GrooveControl" "$appExe $\"%1$\""
  ${EndIf}
!macroend

!macro customUnInstall
  !insertmacro APP_UNASSOCIATE "gcode" "G-code File"
  !insertmacro APP_UNASSOCIATE "gc" "G-code File"
  !insertmacro APP_UNASSOCIATE "tap" "G-code File"
  !insertmacro APP_UNASSOCIATE "nc" "G-code File"
  !insertmacro APP_UNASSOCIATE "cnc" "G-code File"

  # Remove the auto-run keys if they were set by the software
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "groove.control"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "groove.control"
!macroend
