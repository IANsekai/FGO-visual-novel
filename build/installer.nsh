!macro customInstall
  ; 在安装目录直接放一个明显的卸载入口，同时保留 electron-builder 生成的标准卸载程序。
  CreateShortCut "$INSTDIR\卸载.lnk" "$INSTDIR\${UNINSTALL_FILENAME}" "" "$INSTDIR\${UNINSTALL_FILENAME}" 0
!macroend
