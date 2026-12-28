// Audio worklet: turns the microphone into 16 kHz mono blocks of 480 samples (30 ms).
// A windowed-sinc filter removes sound above 7.2 kHz first. Without it, high frequencies fold back and blur consonants.
registerProcessor('mic',class extends AudioWorkletProcessor{
  constructor(){super();this.out=new Float32Array(480);this.n=0;this.step=sampleRate/16000;this.half=Math.ceil(16*this.step);this.buf=new Float32Array(8192);this.end=0;this.at=this.half;this.cut=Math.min(.5,7200/sampleRate)}
  process(inputs){const x=inputs[0][0];if(!x)return true;
    if(this.end+x.length>this.buf.length){const from=Math.max(0,Math.floor(this.at)-this.half-1);this.buf.copyWithin(0,from,this.end);this.end-=from;this.at-=from}
    this.buf.set(x,this.end);this.end+=x.length;
    while(this.at+this.half<this.end){const c=Math.floor(this.at),f=this.at-c;let s=0,w=0;
      for(let i=-this.half+1;i<=this.half;i++){const d=i-f,k=(d===0?2*this.cut:Math.sin(2*Math.PI*this.cut*d)/(Math.PI*d))*(.5+.5*Math.cos(Math.PI*d/(this.half+1)));s+=this.buf[c+i]*k;w+=k}
      this.out[this.n++]=s/w;this.at+=this.step;if(this.n===480){this.port.postMessage(this.out);this.out=new Float32Array(480);this.n=0}}
    return true}
});
