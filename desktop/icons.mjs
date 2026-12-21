// Draw the same two paths used by the editor logo, with 4x antialiasing.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

function uint(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
function chunk(type, data) {
  const bytes = Buffer.concat([Buffer.from(type), data]);
  let crc = -1;
  for (const b of bytes) {
    crc ^= b;
    for (let i=0; i<8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return Buffer.concat([uint(data.length), bytes, uint(~crc)]);
}
function png(n) {
  const bytes = Buffer.alloc((4*n+1)*n);
  for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
    let alpha=0, white=0, green=0;
    for (let v=0; v<4; v++) for (let u=0; u<4; u++) {
      const x = (i+(u+.5)/4)*32/n, y=(j+(v+.5)/4)*32/n;
      if (Math.max(0, Math.abs(x-16)-7)**2+Math.max(0, Math.abs(y-16)-7)**2 > 81) continue;
      alpha++;
      if (x>=8 && y>=7 && y<25 && (x<13 || (y>=20 && x<25-(y-20)*.8))) white++;
      const dx = x-22+(y-7)*2/3;
      if (y>=7 && y<16 && dx>=0 && dx<5) green++;
    }
    if (!alpha) continue;
    const pos = j*(4*n+1)+1+i*4;
    for (let k=0;k<3;k++) bytes[pos+k] = Math.round(
      ([67,86,237][k]*(alpha-white-green)+255*white+[167,250,207][k]*green)/alpha);
    bytes[pos+3] = Math.round(255*alpha/16);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([uint(n),uint(n),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(bytes)),chunk('IEND',Buffer.alloc(0))]);
}

export function icons(out) {
  const sizes = [16,32,48,64,128,256];
  const header = Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(sizes.length,4);
  let offset = header.length;
  const images = sizes.map((size,i)=>{
    const image = png(size), pos=6+16*i;
    header[pos]=header[pos+1]=size%256;
    header.writeUInt16LE(1,pos+4);
    header.writeUInt16LE(32,pos+6);
    header.writeUInt32LE(image.length,pos+8);
    header.writeUInt32LE(offset,pos+12);
    offset += image.length;
    return image;
  });
  writeFileSync(path.join(out,'Studio.ico'), Buffer.concat([header,...images]));
  const mac = ['icp4','icp5','icp6','ic07','ic08','ic09','ic10'].map((type,i)=>{
    const size=16*2**i;
    const data=images[sizes.indexOf(size)] ?? png(size);
    return Buffer.concat([Buffer.from(type),uint(data.length+8),data]);
  });
  const data=Buffer.concat(mac);
  writeFileSync(path.join(out,'Studio.icns'),Buffer.concat([Buffer.from('icns'),uint(data.length+8),data]));
}

