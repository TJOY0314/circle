// Keep Firestore's incremental stream; coalesce rendering without polling collections.
export function createForegroundListener(onSnapshot, document, window, clock={set:(fn,ms)=>setTimeout(fn,ms),clear:id=>clearTimeout(id)}) {
 const subscriptions=new Set();let nativeActive=true,paused=false,timer=null;
 const active=()=>!document.hidden&&nativeActive;
 const start=item=>{if(!item.stop&&!item.closed)item.stop=onSnapshot(...item.args)};
 const update=()=>{
  if(timer!==null){clock.clear(timer);timer=null}
  if(active()){paused=false;for(const item of subscriptions)start(item)}
  else if(!paused)timer=clock.set(()=>{timer=null;if(active())return;paused=true;for(const item of subscriptions){item.stop?.();item.stop=null}},60000);
 };
 document.addEventListener('visibilitychange',update);
 window.addEventListener('circle:active',event=>{nativeActive=event.detail.isActive;update()});
 return (...args)=>{const item={args,stop:null,closed:false};subscriptions.add(item);if(!paused)start(item);if(!active()&&timer===null&&!paused)update();return()=>{item.closed=true;item.stop?.();subscriptions.delete(item)}};
}

export function watchBatched(subscribe, interval, callback, onError, clock = {now:Date.now,set:(fn,ms)=>setTimeout(fn,ms),clear:id=>clearTimeout(id)}) {
 let stopped=false,timer=null,last=-Infinity,pending;
 const flush=()=>{timer=null;if(stopped||!pending)return;const value=pending;pending=null;last=clock.now();callback(value)};
 const stop=subscribe(value=>{if(stopped)return;pending=value;const wait=interval-(clock.now()-last);if(wait<=0){if(timer!==null)clock.clear(timer);flush()}else if(timer===null)timer=clock.set(flush,wait)},error=>{if(timer!==null)clock.clear(timer);timer=null;pending=null;if(!stopped)onError?.(error)});
 return()=>{stopped=true;if(timer!==null)clock.clear(timer);pending=null;stop()};
}
