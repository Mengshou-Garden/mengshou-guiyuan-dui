export type WorldV4QualityMode='auto'|'smooth'|'fine';
/** Foreground frame-time windows only. Hysteresis prevents quality flapping. */
export class WorldV4Quality {
 mode:WorldV4QualityMode='auto';effective:'smooth'|'fine'='fine';averageFrameMs=0;
 private elapsed=0;private frames=0;private slow=0;private fast=0;
 set(mode:WorldV4QualityMode):boolean{
  if(!['auto','smooth','fine'].includes(mode)||mode===this.mode)return false;
  this.mode=mode;this.elapsed=0;this.frames=0;this.slow=0;this.fast=0;
  if(mode!=='auto')this.effective=mode;return true;
 }
 sample(seconds:number,visible=true):boolean{
  if(this.mode!=='auto'||!visible||!Number.isFinite(seconds)||seconds<=0||seconds>.25)return false;
  this.elapsed+=seconds;this.frames++;
  if(this.elapsed<2)return false;
  this.averageFrameMs=this.elapsed/this.frames*1000;this.elapsed=0;this.frames=0;
  this.slow=this.averageFrameMs>26?this.slow+1:0;this.fast=this.averageFrameMs<19?this.fast+1:0;
  const before=this.effective;if(this.slow>=2){this.effective='smooth';this.slow=0;}else if(this.fast>=5){this.effective='fine';this.fast=0;}
  return before!==this.effective;
 }
}
