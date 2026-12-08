type Commune = {name:string; province:string; lat:number; lon:number; employedResidents:number; modeSharesPct:Record<string,number>};
type Workplace = {province:string; lat:number; lon:number; permanentJobs:number};
export function distanceKm(a:{lat:number;lon:number},b:{lat:number;lon:number}) {
  const r=Math.PI/180, dlat=(b.lat-a.lat)*r, dlon=(b.lon-a.lon)*r;
  const q=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2;
  return Math.max(5,6371*2*Math.asin(Math.sqrt(Math.min(1,q))));
}
// Reconstruct the full existing gravity model, not its 65 displayed map arcs.
export function buildSpatialAllocation(communes:Commune[], workplaces:Workplace[]) {
  const totalJobs=workplaces.reduce((s,w)=>s+w.permanentJobs,0);
  const totalResidents=communes.reduce((s,c)=>s+c.employedResidents,0);
  if (!totalJobs || !totalResidents) return [];
  const distances=communes.map(c=>workplaces.map(w=>distanceKm(c,w)));
  const matrix=communes.map((c,i)=>workplaces.map((w,j)=>distances[i][j]**-1.35*Math.max(1,w.permanentJobs)));
  for(let k=0;k<120;k++) {
    matrix.forEach((row,i)=>{const sum=row.reduce((a,b)=>a+b,0); const target=communes[i].employedResidents*totalJobs/totalResidents; row.forEach((v,j)=>{row[j]=v*target/Math.max(sum,1e-12);});});
    workplaces.forEach((w,j)=>{const sum=matrix.reduce((s,row)=>s+row[j],0); matrix.forEach(row=>{row[j]*=w.permanentJobs/Math.max(sum,1e-12);});});
  }
  return workplaces.map((w,j)=>({province:w.province, origins:communes.map((c,i)=>({name:c.name,province:c.province,weight:matrix[i][j]/w.permanentJobs,distance:distances[i][j],carShare:(c.modeSharesPct['Voiture privée']??0)/100}))}));
}
export function spatialScenario(allocation:ReturnType<typeof buildSpatialAllocation>[number], jobs:number, occupancy:number) {
  const safeJobs=Math.max(0,Number.isFinite(jobs)?jobs:0), safeOccupancy=Math.max(1,occupancy);
  const carKm=allocation.origins.reduce((s,c)=>s+safeJobs*c.weight*c.carShare*c.distance*2/safeOccupancy,0);
  const origins=Object.entries(allocation.origins.reduce<Record<string,number>>((out,c)=>{out[c.province]=(out[c.province]??0)+safeJobs*c.weight;return out;},{})).map(([province,workers])=>({province,workers})).sort((a,b)=>b.workers-a.workers);
  return {carKm,litres:carKm*.07,origins,meanDistance:allocation.origins.reduce((s,c)=>s+c.weight*c.distance,0),carWorkers:allocation.origins.reduce((s,c)=>s+safeJobs*c.weight*c.carShare,0)};
}
