import { ExternalTexture } from 'three';
import { integrate } from './strand-kernel.js';

// WebGL 2 transform feedback. One vertex invocation advances one complete
// chain, returning a float4 for each node. PIXEL_UNPACK_BUFFER keeps the new
// positions on the GPU. No readback occurs while the theatre is playing.
export function accelerator(renderer,sim) {
  if(!renderer||sim.count<8192)return null;
  const gl=renderer.getContext();
  const {width,height,nodes,count,view}=sim;
  if(!gl.createTransformFeedback || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)<5 ||
    gl.getParameter(gl.MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS)<4*nodes ||
    gl.getParameter(gl.MAX_VERTEX_OUTPUT_COMPONENTS)<4*nodes+4)return null;
  const cleanup=[];
  function own(item,method){
    if(!item)throw new Error('Could not allocate '+method);
    cleanup.push(()=>gl[method](item));return item;
  }
  function dispose(){
    while(cleanup.length)cleanup.pop()();
  }
  function compile(type,source){
    const shader=own(gl.createShader(type),'deleteShader');
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  function texture(rows,internal=gl.RGBA32F){
    const t=own(gl.createTexture(),'deleteTexture');
    gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texStorage2D(gl.TEXTURE_2D,1,internal,width,rows);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    return t;
  }
  function upload(tex,array,stride){
    gl.bindTexture(gl.TEXTURE_2D,tex);
    const format=stride===3?gl.RGB:gl.RGBA;
    const rows=Math.floor(array.length/(stride*width)), tail=array.length/stride-rows*width;
    if(rows)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,width,rows,format,gl.FLOAT,array);
    if(tail)gl.texSubImage2D(gl.TEXTURE_2D,0,0,rows,tail,1,format,gl.FLOAT,array,rows*stride*width);
  }
  function start(){
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH,0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS,0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS,0);
  }
  function finish(){
    gl.bindVertexArray(null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,null);
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,null);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,null);
    gl.disable(gl.RASTERIZER_DISCARD);
    for(let i=0;i<5;i++){
      gl.activeTexture(gl.TEXTURE0+i);
      gl.bindTexture(gl.TEXTURE_2D,null);
    }
    renderer.resetState();
  }
  try{
    start();
    const program=own(gl.createProgram(),'deleteProgram');
    // WebGL forbids capturing an array as one varying. Declare an output
    // for each node, then write the local integration results in order.
    const outputs=Array.from({length:nodes},(_,i)=>'particle'+i);
    const code=integrate.replace('out vec4 points[NODES];',outputs.map(x=>'out vec4 '+x+';').join('\n'))
      .replace('void main(){','void main(){\n    vec4 points[NODES];')
      .replace(/}\s*$/,outputs.map((name,i)=>'    '+name+'=points['+i+'];').join('\n')+'\n}')
      .replaceAll('NODES',String(nodes));
    gl.attachShader(program,compile(gl.VERTEX_SHADER,code));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;out vec4 color;void main(){color=vec4(0.);}'));
    gl.transformFeedbackVaryings(program,outputs,gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
    const capture=gl.getTransformFeedbackVarying(program,0);
    if(!capture||capture.size!==1||gl.getProgramParameter(program,gl.TRANSFORM_FEEDBACK_VARYINGS)!==nodes||capture.type!==gl.FLOAT_VEC4)throw new Error('Transform feedback array');
    const vao=own(gl.createVertexArray(),'deleteVertexArray');
    const tf=own(gl.createTransformFeedback(),'deleteTransformFeedback');
    const buffer=own(gl.createBuffer(),'deleteBuffer');
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,buffer);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,width*height*16,gl.DYNAMIC_COPY);
    gl.useProgram(program);
    const uniform=key=>gl.getUniformLocation(program,'u'+key);
    const motion=uniform('Motion'),wind=uniform('Wind'),chest=uniform('Centre');
    ['Rest','Mode','Seed','P','History'].forEach((key,i)=>gl.uniform1i(uniform(key),i));
    const tex=[texture(height,gl.RGB32F),texture(height,gl.RGB32F),
               texture(Math.ceil(count/width),gl.RGB32F),texture(height),texture(height)];
    const map=new ExternalTexture(tex[3]);
    const fault=gl.getError();
    if(fault!==gl.NO_ERROR)throw new Error('GPU resources '+fault);
    function seed(){
      start();
      upload(tex[0],view.rest,3);upload(tex[1],view.mode,3);upload(tex[2],view.seed,3);
      upload(tex[3],view.output,4);upload(tex[4],view.output,4);
      finish();
    }
    function step(h,time,sx,sz,wx,wy,wz,cx,cy,cz){
      if(h<=0){
        sim.step(0,time,sx,sz,wx,wy,wz,cx,cy,cz);
        start();
        upload(tex[3],view.output,4);upload(tex[4],view.output,4);
        finish();
        return;
      }
      start();
      gl.useProgram(program);gl.bindVertexArray(vao);
      for(let i=0;i<5;i++){
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,tex[i]);
      }
      gl.uniform4f(motion,h,time,sx,sz);
      gl.uniform4f(wind,wx,wy,wz,0);
      gl.uniform4f(chest,cx,cy,cz,sim.headOffset);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,tf);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,buffer);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS,0,count);
      gl.endTransformFeedback();
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,buffer);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,width,height,gl.RGBA,gl.FLOAT,0);
      const prior=tex[3];tex[3]=tex[4];tex[4]=prior;
      map.sourceTexture=tex[3];
      finish();
    }
    // Explicit synchronous probe for the numerical parity test, never called
    // by the animation loop.
    function samples(){
      const out=new Float32Array(count*nodes*4);
      gl.bindBuffer(gl.COPY_READ_BUFFER,buffer);
      gl.getBufferSubData(gl.COPY_READ_BUFFER,0,out);
      gl.bindBuffer(gl.COPY_READ_BUFFER,null);
      return out;
    }
    return {seed,step,map,samples,dispose};
  }catch(error){
    dispose();
    console.warn('毛髪はCPUで計算します。',error);
    return null;
  }finally{finish()}
}
