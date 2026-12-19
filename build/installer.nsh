; Extra uninstall step for COMIX (included by electron-builder).
;
; electron-builder's uninstaller deletes COMIX's file classes and its "Open with" entries,
; but leaves the extension's default value pointing at the deleted class. Clear that value,
; and only when it still names COMIX, so another program's association is never touched.

!macro comixClearAssociation EXT PROGID
  ReadRegStr $0 SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  StrCmp $0 "${PROGID}" 0 +2
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" ""
!macroend

!macro customUnInstall
  !insertmacro comixClearAssociation "cbr" "COMIX Comic Book RAR"
  !insertmacro comixClearAssociation "cbz" "COMIX Comic Book ZIP"
  !insertmacro comixClearAssociation "cb7" "COMIX Comic Book 7z"
  !insertmacro comixClearAssociation "cbt" "COMIX Comic Book TAR"
!macroend
