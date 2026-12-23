"use strict";
var Zip = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // ../web-app/src/zip.ts
  var zip_exports = {};
  __export(zip_exports, {
    zip: () => zip
  });
  var TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 3988292384 ^ n >>> 1 : n >>> 1;
    return n >>> 0;
  });
  async function crc(b) {
    let c = 4294967295;
    for (const x of new Uint8Array(await b.arrayBuffer())) c = TABLE[(c ^ x) & 255] ^ c >>> 8;
    return (c ^ 4294967295) >>> 0;
  }
  async function zip(files) {
    const parts = [], index = [], t = /* @__PURE__ */ new Date(), time = t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, day = t.getFullYear() - 1980 << 9 | t.getMonth() + 1 << 5 | t.getDate();
    let at = 0, listed = 0;
    for (const { name, data } of files) {
      const id = new TextEncoder().encode(name), sum = await crc(data);
      const head = (dir) => {
        const h = new DataView(new ArrayBuffer(dir ? 46 : 30)), o = dir ? 6 : 4;
        h.setUint32(0, dir ? 33639248 : 67324752, true);
        if (dir) {
          h.setUint16(4, 20, true);
          h.setUint32(42, at, true);
        }
        h.setUint16(o, 20, true);
        h.setUint16(o + 2, 2048, true);
        h.setUint16(o + 6, time, true);
        h.setUint16(o + 8, day, true);
        h.setUint32(o + 10, sum, true);
        h.setUint32(o + 14, data.size, true);
        h.setUint32(o + 18, data.size, true);
        h.setUint16(o + 22, id.length, true);
        return h.buffer;
      };
      parts.push(head(false), id, data);
      index.push(head(true), id);
      listed += 46 + id.length;
      at += 30 + id.length + data.size;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 101010256, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, listed, true);
    end.setUint32(16, at, true);
    return new Blob([...parts, ...index, end.buffer], { type: "application/zip" });
  }
  return __toCommonJS(zip_exports);
})();
