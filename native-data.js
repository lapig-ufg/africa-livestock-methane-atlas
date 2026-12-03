"use strict";

window.atlasNative = (() => {
  const radius = 6378137;
  const rad = Math.PI/180;
  const tileSize = 128;
  const tiles = new Map();
  const images = new Map();
  let config, atlas, stops;

  function project(lon,lat) {
    // The atlas extent intersects these three lobes of ESRI:54052.
    const lobe = lat>=0 ? 0 : lon<=-20 ? 1 : 2;
    const center = [30,-60,20][lobe]*rad;
    const phi = lat*rad, lambda = lon*rad-center;
    if (Math.abs(lat)<=40.7366666667) {
      return [radius*(center+lambda*Math.cos(phi)),radius*phi,lobe];
    }
    let angle = phi;
    for (let i=0; i<12; i++) {
      const delta = (2*angle+Math.sin(2*angle)-Math.PI*Math.sin(phi))/(2+2*Math.cos(2*angle));
      angle -= delta;
      if (Math.abs(delta)<1e-13) break;
    }
    const x = center+2*Math.SQRT2/Math.PI*lambda*Math.cos(angle);
    const y = Math.SQRT2*Math.sin(angle)-Math.sign(lat)*0.0528035274542;
    return [radius*x,radius*y,lobe];
  }

  function setup(data) {
    atlas = data;
    config = data.native;
    stops = data.staticGrid.stops.map(Math.log1p);
  }

  function image(file) {
    if (!images.has(file)) {
      const url = new URL(file,config.base);
      const task = GeoTIFF.fromUrl(url.href,{allowFullFile:false,blockSize:16384,cacheSize:24})
        .then(tiff=>tiff.getImage())
        .catch(error=>{images.delete(file); throw error;});
      images.set(file,task);
    }
    return images.get(file);
  }

  function cell(grid,x,y) {
    const [left,dx,,top,,dy] = grid.transform;
    const c = Math.floor((x-left)/dx), r = Math.floor((y-top)/dy);
    return c>=0 && c<grid.width && r>=0 && r<grid.height ? [c,r] : null;
  }

  async function windowData(file, window) {
    const raster = await image(file);
    const data = await raster.readRasters({window,samples:[0],interleave:true});
    const nodata = raster.getGDALNoData();
    return {data,nodata};
  }

  function valid(value,nodata) {
    return Number.isFinite(value) && value>=0 && value!==nodata;
  }

  function within(lon,lat) {
    const [left,bottom,right,top] = atlas.extent;
    return lon>=left && lon<=right && lat>=bottom && lat<=top;
  }

  async function pixel(worldX,worldY) {
    const result = {headcounts:{}};
    const [lon,lat] = unproject(worldX,worldY);
    if (!within(lon,lat)) return result;
    const [x,y] = project(lon,lat);
    const windows = await Promise.all(config.grids.map(async grid=>{
      const point = cell(grid,x,y);
      if (!point) return null;
      const [c,r] = point;
      const window = [c,r,c+1,r+1];
      const mask = await windowData(grid.mask,window);
      return mask.data[0]>0 ? window : null;
    }));
    const tasks = [];
    for (const [metric, values] of [["emissions",result],["headcounts",result.headcounts]]) {
      for (const [key, entry] of Object.entries(config[metric])) {
        const window = windows[entry.grid];
        if (window) tasks.push({values,key,entry,window});
      }
    }
    let next = 0;
    let failure;
    await Promise.all(Array.from({length:6},async ()=>{
      while (next<tasks.length && !failure) {
        const {values,key,entry,window}=tasks[next++];
        try {
          const {data,nodata}=await windowData(entry.file,window);
          if (valid(data[0],nodata)) values[key]=data[0]*entry.factor;
        } catch (error) {
          failure=error;
        }
      }
    }));
    if (failure) throw failure;
    return result;
  }

  function windowsFor(grid,coordinates) {
    const groups = [[],[],[]];
    coordinates.forEach(([x,y,lobe,i])=>{
      const point = cell(grid,x,y);
      if (point) groups[lobe].push([point[0],point[1],i]);
    });
    return groups.filter(points=>points.length).map(points=>{
      let left=grid.width, top=grid.height, right=0, bottom=0;
      for (const [x,y] of points) {
        left=Math.min(left,x); right=Math.max(right,x+1);
        top=Math.min(top,y); bottom=Math.max(bottom,y+1);
      }
      return {points,window:[left,top,right,bottom]};
    });
  }

  async function paint(z,tx,ty,year,active) {
    const coordinates = [];
    for (let j=0;j<tileSize;j++) {
      for (let i=0;i<tileSize;i++) {
        const [lon,lat] = unproject((tx*tileSize+i+.5)/2**z,(ty*tileSize+j+.5)/2**z);
        if (within(lon,lat)) coordinates.push([...project(lon,lat),j*tileSize+i]);
      }
    }
    if (!coordinates.length) return null;
    const entries = active.map(a=>config.emissions[`${year}/${a}`]).filter(Boolean);
    const sum = new Float64Array(tileSize*tileSize);
    const covered = new Uint8Array(sum.length);
    for (const index of new Set(entries.map(e=>e.grid))) {
      const grid = config.grids[index];
      for (const {points,window} of windowsFor(grid,coordinates)) {
        const mask = await windowData(grid.mask,window);
        const [left,top,right] = window;
        const width = right-left;
        if (!mask.data.some(value=>value>0)) continue;
        for (const entry of entries.filter(e=>e.grid===index)) {
          const {data,nodata} = await windowData(entry.file,window);
          for (const [x,y,i] of points) {
            const k = (y-top)*width+x-left;
            if (mask.data[k]>0 && valid(data[k],nodata)) {
              sum[i]+=data[k]*entry.factor;
              covered[i]=1;
            }
          }
        }
      }
    }
    const canvas = document.createElement("canvas");
    canvas.width=canvas.height=tileSize;
    const context = canvas.getContext("2d");
    const pixels = context.createImageData(tileSize,tileSize);
    for (let i=0; i<sum.length; i++) {
      if (!covered[i]) continue;
      const value = Math.log1p(sum[i]);
      let end=1;
      while (end<stops.length-1 && value>stops[end]) end++;
      const fraction=Math.min(1,(value-stops[end-1])/(stops[end]-stops[end-1]));
      for (let c=0;c<3;c++) {
        const first=atlas.staticGrid.colors[end-1][c];
        pixels.data[i*4+c]=first+fraction*(atlas.staticGrid.colors[end][c]-first);
      }
      pixels.data[i*4+3]=255;
    }
    context.putImageData(pixels,0,0);
    return canvas;
  }

  function draw(context,year,active,z,ox,oy,width,height) {
    for (let y=Math.floor(oy/tileSize);y<(oy+height)/tileSize;y++) {
      for (let x=Math.floor(ox/tileSize);x<(ox+width)/tileSize;x++) {
        const key = `${z}/${x}/${y}/${year}/${active.join(",")}`;
        if (!tiles.has(key)) {
          const entry={canvas:null};
          tiles.set(key,entry);
          if (tiles.size>180) tiles.delete(tiles.keys().next().value);
          paint(z,x,y,year,active).then(canvas=>{
            entry.canvas=canvas;
            queueMap();
          }).catch(()=>{
            if (state.year===year && map.z===z && state.active.join(",")===active.join(","))
              $("mapStatus").textContent="Could not load 1 km data. Check the COG host and its HTTP range/CORS settings.";
          });
        }
        const canvas=tiles.get(key).canvas;
        if (canvas) context.drawImage(canvas,Math.round(x*tileSize-ox),Math.round(y*tileSize-oy));
      }
    }
  }

  return {setup,project,draw,pixel};
})();
