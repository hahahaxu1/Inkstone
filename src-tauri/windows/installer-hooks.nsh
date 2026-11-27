!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\.md\ShellNew" "NullFile" ""
  WriteRegStr HKCU "Software\Classes\.markdown\ShellNew" "NullFile" ""
  WriteRegStr HKCU "Software\Classes\.mdown\ShellNew" "NullFile" ""
  WriteRegStr HKCU "Software\Classes\.mkd\ShellNew" "NullFile" ""
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegKey HKCU "Software\Classes\Markdown Document"
  DeleteRegKey HKCU "Software\Classes\Inkstone.Markdown"
  DeleteRegKey HKCU "Software\Classes\Applications\inkstone.exe"

  DeleteRegValue HKCU "Software\Classes\.md" "Markdown Document_backup"

  ReadRegStr $0 HKCU "Software\Classes\.md" ""
  StrCmp $0 "Markdown Document" 0 +2
    DeleteRegValue HKCU "Software\Classes\.md" ""

  DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "Inkstone.Markdown"
  DeleteRegValue HKCU "Software\Classes\.markdown\OpenWithProgids" "Inkstone.Markdown"
  DeleteRegValue HKCU "Software\Classes\.mdown\OpenWithProgids" "Inkstone.Markdown"
  DeleteRegValue HKCU "Software\Classes\.mkd\OpenWithProgids" "Inkstone.Markdown"

  DeleteRegValue HKCU "Software\Classes\.md\ShellNew" "NullFile"
  DeleteRegValue HKCU "Software\Classes\.markdown\ShellNew" "NullFile"
  DeleteRegValue HKCU "Software\Classes\.mdown\ShellNew" "NullFile"
  DeleteRegValue HKCU "Software\Classes\.mkd\ShellNew" "NullFile"

  Delete "$LOCALAPPDATA\com.inkstone.editor\bin\inkstone.cmd"
!macroend