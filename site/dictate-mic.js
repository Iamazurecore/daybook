// Audio worklet: turns the microphone into 16 kHz mono blocks of 480 samples (30 ms)
registerProcessor('mic',class extends AudioWorkletProcessor{
  constructor(){super();this.out=new Float32Array(480);this.n=0;this.step=sampleRate/16000;this.sum=0;this.cnt=0;this.at=0}
  process(inputs){const x=inputs[0][0];if(!x)return true;
    for(let i=0;i<x.length;i++){this.sum+=x[i];this.cnt++;this.at++;if(this.at>=this.step){this.at-=this.step;this.out[this.n++]=this.sum/this.cnt;this.sum=this.cnt=0;if(this.n===480){this.port.postMessage(this.out);this.out=new Float32Array(480);this.n=0}}}
    return true}
});
