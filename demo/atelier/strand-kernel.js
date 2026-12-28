// Generated from AtelierKernel.cs by tools/atelier/compute.py.
export const integrate=`#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uRest,uMode,uSeed,uP,uHistory;
uniform vec4 uCentre,uWind,uMotion;
out vec4 points[NODES];
ivec2 at(int i){return ivec2(i&2047,i>>11);}

float squared(vec3 v) { return dot(v,v); }

vec3 Unit(vec3 v)
{
    return v * inversesqrt(max(dot(v, v), 1e-16));
}

vec3 Limit(vec3 v, float size)
{
    float r = dot(v, v);
    return r > size*size ? v*(size*inversesqrt(r)) : v;
}

float Wave(float u)
{
    float w = abs((u - floor(u))*4.0-2.0)-1.0;
    return w*(1.5-.5*w*w);
}

vec3 Avoid(vec3 pos, vec3 centre, vec3 invRadius, vec3 original)
{
    vec3 r = (pos-centre)*invRadius;
    float q = squared(r);
    if (q >= 1.0 || q < 1e-8) return pos;
    // Roots already inside a coarse collider must not pop at rest.
    float depth = min(1.0,squared((original-centre)*invRadius));
    return depth > q ? centre+(pos-centre)*sqrt(depth/q) : pos;
}

void main(){
    gl_Position=vec4(0.,0.,0.,1.);
    gl_PointSize=1.;
    int s=gl_VertexID;
    const int nodes=NODES;
    float dt =uMotion.x, sx = uMotion.z, sz = uMotion.w;
    float chestX = uCentre.x, chestY = uCentre.y, chestZ = uCentre.z;
    float headOffset = uCentre.w;
    float wx = uWind.x, wy = uWind.y, wz = uWind.z;
    vec3 variation = texelFetch(uSeed,at(s),0).xyz;
    float clock=uMotion.y;
float h = clamp(dt,0.0,1.0/60.0);
float drag = 1.0/(1.0+14.0*h);
vec3 chest = vec3(chestX,chestY,chestZ);
vec3 wind = Limit(vec3(wx,wy,wz),2.5);
vec3 skull = vec3(0.0,1.611+headOffset,.042+.034*headOffset);
vec3 headRadius = vec3(13.65,10.34,10.6);
vec3 shoulderRadius = vec3(5.1,3.8,6.51)*(1.0-.39*headOffset);
float shoulderY = 1.34+.82*headOffset;
float phase = variation.x;
float fly = variation.z;
float stiffness = variation.y*(1.0-.37*fly);
float gust = Wave(phase+clock*(.94+variation.y*.77));
vec3 acceleration = wind*((4.61+2.2*gust)*(1.0+fly));
acceleration.y += -.58+.41*gust;
float kShape = 774.0*stiffness;
int offset = s*nodes;
vec3 parent = texelFetch(uRest,at(offset),0).xyz;
vec3 goalParent = parent;
float arcLength = 0.0;
for (int j = 0; j < nodes; j++)
{
    int i = offset+j;
    vec3 m = texelFetch(uMode,at(i),0).xyz;
    vec3 goal = texelFetch(uRest,at(i),0).xyz+vec3(sx*m.y,0.0,sz*m.z);
    vec4 packedPoint = texelFetch(uP,at(i),0);
    vec3 position = packedPoint.xyz;
    vec3 q = goal;
    if (j != 0 && h>0.0)
    {
        arcLength += m.x;
        float fraction = float(j)/float(nodes-1);
        float free = min(1.0,arcLength*10.0)*(.27+.73*fraction);
        // Verlet prediction, shape memory and a local bending
        // target in the transported frame of the parent node.
        vec3 d = position-texelFetch(uHistory,at(i),0).xyz;
        vec3 bend = parent+(goal-goalParent)-position;
        q = position+drag*d+(h*h)*(acceleration*free+kShape*(goal-position)+473.0*bend);
        float travel = .00027+free*(.011+.014*fly);
        q = goal+Limit(q-goal,travel);
        if (q.y > 1.49+headOffset) q = Avoid(q,skull,headRadius,texelFetch(uRest,at(i),0).xyz);
        if (q.y < 1.52+headOffset && q.z<.008)
        {
            vec3 body = chest+(q.y < shoulderY ? vec3(0.0,q.y-shoulderY,0.0) : vec3(0.,0.,0.));
            q = Avoid(q,body,shoulderRadius,texelFetch(uRest,at(i),0).xyz+vec3(0.0,0.0,-.007));
        }
        // A forward arcLength projection makes every exposed
        // segment inextensible, including the last particle.
        q = parent+Unit(q-parent)*m.x;
    }
        points[j]=vec4(q,packedPoint.w);
        parent=q;
        goalParent=goal;
    }
}
`;
