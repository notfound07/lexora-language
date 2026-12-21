#define Stage GetEnv("LEXORA_STAGE")
#define Arch GetEnv("LEXORA_ARCH")
#define Version GetEnv("LEXORA_VERSION")
[Setup]
AppId=LexoraStudioPreview-{#Arch}
AppName=Lexora Studio Preview
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\Lexora Studio {#Arch}
PrivilegesRequired=lowest
ChangesEnvironment=yes
OutputDir={#Stage}\..\..\..\releases\v{#Version}-preview
OutputBaseFilename=Lexora-Setup-{#Version}-{#Arch}
SetupIconFile={#Stage}\Studio.ico
UninstallDisplayIcon={app}\Studio.ico
Compression=lzma2
SolidCompression=yes
#if Arch == "arm64"
ArchitecturesAllowed=arm64
#else
ArchitecturesAllowed=x64compatible
#endif

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{userprograms}\Lexora Studio"; Filename: "{app}\Lexora.html"; IconFilename: "{app}\Studio.ico"
Name: "{userdesktop}\Lexora Studio"; Filename: "{app}\Lexora.html"; IconFilename: "{app}\Studio.ico"

[Code]
procedure ChangeUserPath(Add: Boolean);
var
  OldPath, Folder, Updated, Element: String;
  PosSep: Integer;
  Found: Boolean;
begin
  Folder := ExpandConstant('{app}\bin');
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', OldPath) then OldPath := '';
  Updated := '';
  Found := False;
  while OldPath <> '' do begin
    PosSep := Pos(';', OldPath);
    if PosSep = 0 then PosSep := Length(OldPath)+1;
    Element := Copy(OldPath, 1, PosSep-1);
    Delete(OldPath, 1, PosSep);
    if CompareText(Element, Folder)=0 then Found := True
    else if Element<>'' then Updated := Updated+Element+';';
  end;
  if Add then begin
    if Found then Exit;
    Updated := Updated+Folder;
    RegWriteStringValue(HKCU, 'Software\Lexora\{#Arch}', 'OwnPath','1');
  end else begin
    if not RegValueExists(HKCU, 'Software\Lexora\{#Arch}', 'OwnPath') then Exit;
    RegDeleteValue(HKCU, 'Software\Lexora\{#Arch}', 'OwnPath');
  end;
  RegWriteExpandStringValue(HKCU, 'Environment', 'Path', Updated);
end;

procedure CurStepChanged(Current: TSetupStep);
begin
  if Current=ssPostInstall then ChangeUserPath(True);
end;
procedure CurUninstallStepChanged(Current: TUninstallStep);
begin
  if Current=usPostUninstall then ChangeUserPath(False);
end;

