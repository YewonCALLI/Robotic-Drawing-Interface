let runtime;
self.onmessage = async ({data}) => {
 try {
  if (!runtime) {
   self.postMessage({status:'loading'});
   importScripts('/python/pyodide.js');
   runtime = await loadPyodide({indexURL:'/python/'});
  }
  runtime.globals.set('_source',data.code);
  runtime.globals.set('_spacing',data.spacing);
  runtime.globals.set('_seed',data.seed);
  const json = await runtime.runPythonAsync(`
import json
_namespace = {}
exec(_source, _namespace)
_result = _namespace['generate'](size=100, spacing=int(_spacing), seed=int(_seed))
json.dumps(_result, allow_nan=False)
`);
  const lines=JSON.parse(json);
  if(!Array.isArray(lines)||lines.length>2000) throw Error('Return at most 2,000 polylines.');
  let count=0;
  for(const line of lines){
   if(!Array.isArray(line)||line.length<2) throw Error('Each polyline needs at least 2 points.');
   for(const point of line){
    if(!Array.isArray(point)||point.length!==2||!point.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<100000))throw Error('Points must be finite [x, y] pairs.');
    if(++count>100000)throw Error('Limit: 100,000 points per preset.');
   }
  }
  runtime.globals.delete('_source');
  self.postMessage({lines});
 } catch(error) {self.postMessage({error:String(error.message||error)});}
};
