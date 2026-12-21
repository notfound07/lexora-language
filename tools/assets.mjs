export function assets(v){

  return [
    ['Windows x64','Lexora-Setup-'+v+'-x64.exe'],
    ['Windows ARM64','Lexora-Setup-'+v+'-arm64.exe'],
    ['macOS universal','Lexora-Studio-macOS-universal.dmg'],
    ['macOS installer','Lexora-Studio-macOS-universal.pkg'],
    ['Linux AMD64','lexora_'+v+'_amd64.deb'],
    ['Linux ARM64','lexora_'+v+'_arm64.deb'],
    ['Node.js CLI','lexora-'+v+'.tgz'],
    ['VS Code','Lexora-'+v+'.vsix'],
    ['Offline Studio','Lexora.html'],
    ['SHA-256 checksums','SHA256SUMS.txt']
  ];
}
