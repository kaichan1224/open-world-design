// Shader chunks match the vendored r180 MeshStandardMaterial. The data in
// maps.cjs uses the free channels of the glTF metallic-roughness texture.
// Only direct illumination changes, so scene shadows, HDR reflections,
// image-based lighting, skinning and morphs follow the standard renderer.
const direct = `
void atelierLight(IncidentLight lamp, vec3 n, vec3 v, PhysicalMaterial paint,
                  inout ReflectedLight light, vec3 mapData, mat3 basis) {
  vec3 l = lamp.direction;
  float nl = dot(n,l);
  vec3 energy = lamp.color * RECIPROCAL_PI;
  #ifdef ATELIER_SKIN
    // A wider red lobe softens the terminator. A thin-tissue mask limits
    // the backlit contribution to the ear rims, nose and lips.
    vec3 wrap = vec3(.255,.121,.087);
    vec3 softN = normalize(mix(n,basis[2],.58));
    vec3 fill = saturate((dot(softN,l)+wrap)/(1.0+wrap));
    float transmission = mapData.r * saturate(-nl) * saturate(-dot(l,v));
    fill += vec3(.36,.058,.027)*transmission;
    light.directDiffuse += energy * paint.diffuseColor * fill;
    light.directSpecular += lamp.color * saturate(nl) * BRDF_GGX(l,v,n,paint);
  #else
    // The principal direction is stored as an unoriented line. Evaluate
    // the squared projection without atan or branch cuts across mirrored UVs.
    vec3 h = normalize(l+v);
    vec2 f = mapData.rb*2.0-1.0;
    float u = dot(h,basis[0]), w = dot(h,basis[1]);
    float along = max(.0,.5*((1.+f.x)*u*u+(1.-f.x)*w*w)+f.y*u*w);
    float nh = saturate(dot(n,h));
    float narrow = exp2(-along*110.0)*pow(nh,7.);
    float broad = exp2(-along*28.0)*pow(nh,3.);
    vec3 sheen = vec3(.089)*narrow + sqrt(paint.diffuseColor)*.23*broad;
    float fiber = saturate(1.65-1.75*paint.roughness);
    light.directSpecular += energy * sheen * fiber * saturate(.28+nl);
    light.directDiffuse += energy * paint.diffuseColor * (saturate(nl)+.19*saturate(-nl));
  #endif
}
#undef RE_Direct
#define RE_Direct(src,pos,norm,view,cc,mat,result) atelierLight(src,norm,view,mat,result,texelRoughness.rgb,tbn)
`;

const folds = `
  vec2 at = vRoughnessMapUv;
  float left = smoothstep(.511,.522,at.y);
  float tension = mix(muscles.z,muscles.w,left);
  if (at.x<.807) tension = muscles.x;
  else if (at.x<.842 && abs(at.y-.5166)<.021) tension = muscles.y*.67;
  float crease = smoothstep(.015,.88,texelRoughness.b)*min(1.,tension);
  diffuseColor.rgb *= vec3(1.)-vec3(.22,.265,.27)*crease;
  if (tension>.01 && texelRoughness.b>.02) {
    vec2 stepUV = vec2(1./2048.,0.);
    vec2 slope = vec2(texture2D(roughnessMap,at+stepUV).b-texture2D(roughnessMap,at-stepUV).b,
      texture2D(roughnessMap,at+stepUV.yx).b-texture2D(roughnessMap,at-stepUV.yx).b);
    normal=normalize(normal+.52*tension*(slope.x*tbn[0]+slope.y*tbn[1]));
  }
`;

export function dressMaterial(material,muscles) {
  if (material.name.startsWith('eye_')) {
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
        // Shadow of the upper eyelid, a broad reflected window, a secondary
        // pin light and a thin wet lower rim against the sclera.
        vec3 v = normalize(vViewPosition);
        vec2 cornea = normal.xy-.68*v.xy;
        float arc = cornea.y+.36*cornea.x*cornea.x;
        float lid = smoothstep(.02,.43,arc);
        float corner = smoothstep(.34,.85,abs(cornea.x));
        outgoingLight *= vec3(1.,.993,.968) * (1.-.42*lid-.29*corner);
        outgoingLight += diffuseColor.rgb*vec3(.23,.184,.12)*smoothstep(.01,.31,-arc);
        vec2 glint = (cornea-vec2(-.131,.113))*vec2(.94,1.27);
        vec2 fill = cornea-vec2(.185,.064);
        outgoingLight += vec3(1.75,1.84,1.96)*exp(-dot(glint,glint)*284.);
        outgoingLight += vec3(.52,.57,.63)*exp(-dot(fill,fill)*950.);
        float wet=arc+.32;
        outgoingLight += vec3(.042,.041,.039)*exp(-wet*wet*228.)*(1.-corner);
        #include <opaque_fragment>`);
    };
    return;
  }
  if (material.name === 'enamel') {
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight = outgoingLight*mix(.18,1.,vColor.r)+diffuseColor.rgb*.12;\n#include <opaque_fragment>');
    };
    return;
  }
  const skin = material.name === 'skin';
  const hair = material.name.startsWith('hair_');
  if (!skin && !hair) return;
  if (hair) {
    material.alphaTest = .17;
    material.alphaToCoverage = true;
  }
  // Preserve compatibility with an older model already in the browser cache.
  if (!material.normalMap || !material.roughnessMap) return;
  material.normalMap.anisotropy = material.roughnessMap.anisotropy = 4;
  material.defines[skin ? 'ATELIER_SKIN' : 'ATELIER_HAIR'] = 1;
  material.onBeforeCompile = shader => {
    if (skin) {
      shader.uniforms.muscles={value:muscles};
      shader.fragmentShader = 'uniform vec4 muscles;\n'+shader.fragmentShader.replace(
        '#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+folds);
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n'+direct)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef ATELIER_SKIN
          material.specularColor = vec3(.028);
        #else
          material.specularColor = vec3(.034);
        #endif`);
    if (hair) {
      // Retain subpixel coverage of the roots against the forehead.
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
        if (diffuseColor.a < alphaTest) discard;
        diffuseColor.a = smoothstep(.06,.56,diffuseColor.a);`);
    }
  };
}
