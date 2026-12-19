importScripts('transfer.js');
self.onmessage=({data})=>{try{const result=JpegTransfer.transfer(new Uint8Array(data.original),new Uint8Array(data.edited));self.postMessage(result,[result.bytes.buffer]);}catch(error){self.postMessage({error:error instanceof RangeError?'No se ha podido leer este JPEG: datos incompletos o memoria insuficiente.':error.message});}};
