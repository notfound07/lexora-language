"""Build reproducible Debian preview packages without requiring a Linux host."""
import gzip
import io
import json
import os
from pathlib import Path
import tarfile

ROOT=Path(__file__).resolve().parents[2]
BUILD=ROOT/'desktop'/'build'
VERSION=json.loads((ROOT/'package.json').read_text())['version']
OUT=ROOT/'releases'/f'v{VERSION}-preview'
RUNTIMES={
    'amd64':('x64','e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17'),
    'arm64':('arm64','1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31'),
}
def archive(files):
    data=io.BytesIO()
    with tarfile.open(fileobj=data,mode='w',format=tarfile.GNU_FORMAT) as tar:
        # dpkg needs explicit parents before it can stage each .dpkg-new file.
        directories = {parent for name in files for parent in Path(name).parents if parent != Path('.')}
        for directory in sorted(directories):
            entry = tarfile.TarInfo('./' + directory.as_posix())
            entry.type = tarfile.DIRTYPE
            entry.mode = 0o755
            entry.uname = entry.gname = 'root'
            tar.addfile(entry)
        for name,(content,mode) in sorted(files.items()):
            entry=tarfile.TarInfo('./'+name)
            entry.size=len(content)
            entry.mode=mode
            entry.uname=entry.gname='root'
            tar.addfile(entry,io.BytesIO(content))
    return gzip.compress(data.getvalue(),compresslevel=6,mtime=0)

def ar(name,data):
    header=f'{name:<16}{0:<12}{0:<6}{0:<6}{"100644":<8}{len(data):<10}'.encode('ascii')+bytes((96,10))
    assert len(header)==60
    return header+data+(b'\n' if len(data)%2 else b'')

def build(arch,cpu,digest):
    wrapper=(ROOT/'desktop/linux/lexora.sh').read_text().replace('@CPU@',cpu).replace('@HASH@',digest)
    files={'usr/bin/lexora':(wrapper.encode(),0o755),
           'usr/bin/lexora-studio':(b'#!/bin/sh\nexec xdg-open /usr/lib/lexora/Lexora.html\n',0o755),
           'usr/share/applications/lexora-studio.desktop':(b'[Desktop Entry]\nVersion=1.0\nType=Application\nName=Lexora Studio Preview\nExec=lexora-studio\nIcon=lexora-studio\nTerminal=false\nCategories=Development;IDE;\n',0o644),
           'usr/share/icons/hicolor/scalable/apps/lexora-studio.svg':(b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#4356ed"/><path d="M8 7h5v13h12l-4 5H8z" fill="white"/><path d="M16 16l6-9h5l-6 9z" fill="#a7facf"/></svg>',0o644)}
    for file in ('Lexora.html','lexora.cjs','http-worker.cjs'):
        files['usr/lib/lexora/'+file]=((BUILD/'host'/file).read_bytes(),0o644)
    deps='ca-certificates, curl, xz-utils, coreutils, tar'
    dist=os.environ.get('LEXORA_LINUX_'+cpu.upper())
    if dist:
        runtime=Path(dist)
        data=(runtime/'bin/node').read_bytes()
        if data[:4]!=b'\x7fELF' or int.from_bytes(data[18:20],'little')!=({'arm64':183,'amd64':62}[arch]):
            raise ValueError('Incorrect runtime architecture')
        files['usr/lib/lexora/node']=(data,0o755)
        files['usr/share/doc/lexora/NODE-LICENSE']=((runtime/'LICENSE').read_bytes(),0o644)
        deps='ca-certificates, libc6, libstdc++6'
    control=f"""Package: lexora
Version: {VERSION}-1~preview1
Section: devel
Priority: optional
Architecture: {arch}
Maintainer: Lexora developers <local@lexora.invalid>
Depends: {deps}
Recommends: xdg-utils
Description: Lexora interpreter and offline Studio editor (development preview)
 Run .lex programs and open Lexora Studio from the applications menu.
"""
    payload=archive(files)
    pkg=b'!<arch>\n'+ar('debian-binary',b'2.0\n')+ar('control.tar.gz',archive({'control':(control.encode(),0o644)}))+ar('data.tar.gz',payload)
    path=OUT/f'lexora_{VERSION}_{arch}.deb'
    OUT.mkdir(exist_ok=True,parents=True)
    path.write_bytes(pkg)
    with tarfile.open(mode='r:gz',fileobj=io.BytesIO(payload)) as check:
        # Check archive order without relying on an extractor to create missing parents.
        seen = {Path('.')}
        for member in check:
            member_path = Path(member.name)
            if member_path.parent not in seen:
                raise ValueError(f'Missing parent before {member.name}')
            if member.isdir():
                if member.mode != 0o755 or member_path in seen:
                    raise ValueError(f'Invalid directory entry: {member.name}')
                seen.add(member_path)
        for name,(content,mode) in files.items():
            part=check.getmember('./'+name)
            assert part.mode==mode and check.extractfile(part).read()==content
    print('Verified payload',path.name,'bundled runtime' if dist else 'first-run runtime')

if __name__=='__main__':
    for architecture,(processor,sha) in RUNTIMES.items():
        build(architecture,processor,sha)

