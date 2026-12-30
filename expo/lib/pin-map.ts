import type { Ref } from "react";

import type { Place } from "@/lib/branches";

export type PinMapHandle = { moveTo: (place: Place) => void };
export type PinMapProps = { start: Place; onPlace: (place: Place) => void; onError: () => void; ref?: Ref<PinMapHandle> };

/** What the map page reports to the app. */
export type PinMapMessage = { type: "ready" } | { type: "error" } | ({ type: "place" } & Place);

const CDN = "https://cdn.jsdelivr.net/npm";

/**
 * A map page with a pin fixed in its middle: the customer moves the map under it.
 * Google only reports a dropped pin with a paid key, so this uses OpenFreeMap, which needs no key and allows
 * commercial apps. It runs in a web view on phones and a frame on web, and talks to the app in messages.
 */
export const pinMapHtml = (start: Place) => `<!doctype html><html lang="ar"><head>
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<link rel="stylesheet" href="${CDN}/maplibre-gl@5.24.2/dist/maplibre-gl.css" integrity="sha256-qx5w1Z7EBGW65+cDDaLzzPKBM/1QLmK9WY7vut/XpzI=" crossorigin="anonymous">
<style>
html,body,#map{margin:0;width:100%;height:100%;background:#e9e5dc}
#pin{position:absolute;left:50%;top:50%;width:44px;height:56px;margin:-55px 0 0 -22px;pointer-events:none;transition:transform .14s ease-out}
#dot{position:absolute;left:50%;top:50%;width:14px;height:6px;margin:-3px 0 0 -7px;border-radius:50%;background:#000;opacity:.35;pointer-events:none}
.moving #pin{transform:translateY(-10px)}
.maplibregl-ctrl-bottom-left{bottom:36px}
.maplibregl-ctrl-group button{width:44px!important;height:44px!important}
@media (prefers-reduced-motion:reduce){#pin{transition:none}.moving #pin{transform:none}}
</style></head><body><div id="map"></div><div id="dot"></div>
<svg id="pin" viewBox="0 0 44 56"><path d="M22 55C20 47 3 37 3 21A19 19 0 0 1 41 21C41 37 24 47 22 55Z" fill="#BE1E2D" stroke="#fff" stroke-width="2.5"/><circle cx="22" cy="21" r="7" fill="#fff"/></svg>
<script>
var send=function(m){m=JSON.stringify(m);window.ReactNativeWebView?window.ReactNativeWebView.postMessage(m):parent.postMessage(m,"*")};
var fail=function(){send({type:"error"})};
</script>
<script src="${CDN}/maplibre-gl@5.24.2/dist/maplibre-gl.js" integrity="sha256-6ZgdNFWrBbxJPxG37BYUjURFM1ci3B9I7/uKvM+Jbbk=" crossorigin="anonymous" onerror="fail()"></script>
<script>
if(window.maplibregl)try{
var last=[${start.lng},${start.lat}],drawn=false;
maplibregl.setRTLTextPlugin("${CDN}/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.min.js",true);
var map=new maplibregl.Map({container:"map",style:"https://tiles.openfreemap.org/styles/liberty",center:last,zoom:16,minZoom:9,maxZoom:19,dragRotate:false,pitchWithRotate:false,touchPitch:false,attributionControl:{compact:true}});
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.NavigationControl({showCompass:false}),"bottom-left");
map.on("style.load",function(){map.getStyle().layers.forEach(function(l){
var t=l.layout&&l.layout["text-field"];
if(t&&JSON.stringify(t).indexOf("name")>-1)map.setLayoutProperty(l.id,"text-field",["coalesce",["get","name:ar"],["get","name"]]);
});});
map.on("load",function(){drawn=true});
setTimeout(function(){if(!drawn)fail()},20000);
map.on("movestart",function(){document.body.className="moving"});
map.on("moveend",function(){document.body.className="";
var c=map.getCenter();
if(Math.abs(c.lng-last[0])<1e-6&&Math.abs(c.lat-last[1])<1e-6)return;
last=[c.lng,c.lat];send({type:"place",lat:c.lat,lng:c.lng})});
map.on("click",function(e){map.easeTo({center:e.lngLat})});
window.moveTo_=function(lng,lat){map.jumpTo({center:[lng,lat],zoom:17})};
window.addEventListener("message",function(e){if(e.source!==parent||!e.data||e.data.type!=="move")return;moveTo_(e.data.lng,e.data.lat)});
send({type:"ready"});
}catch(e){fail()}
</script></body></html>`;
