const byId = id => document.getElementById(id);
const map = L.map('map').setView([35.2, -5], 8);
map.attributionControl.addAttribution('Site data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · Commune statistics HCP');
const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
});
byId('basemap').onchange = event => event.target.checked ? tiles.addTo(map) : tiles.remove();
function details(feature) {
  const list = document.createElement('dl');
  for (const [key, value] of Object.entries(feature.properties)) {
    const term = document.createElement('dt');
    term.textContent = key.replaceAll('_', ' ');
    const entry = document.createElement('dd');
    if (typeof value === 'string' && /^https?:\/\//.test(value)) {
      const link = document.createElement('a');
      link.href = value;
      link.textContent = value;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      entry.append(link);
    } else {
      entry.textContent = value === null ? 'Unavailable' : String(value);
    }
    list.append(term, entry);
  }
  byId('details').replaceChildren(list);
}
function interactive(feature, layer) {
  const label = document.createElement('span');
  label.textContent = feature.properties.name || feature.properties.site_id;
  layer.bindTooltip(label);
  layer.on('click', () => details(feature));
}
async function load() {
  if (location.protocol === 'file:') return window.ttaSnapshot;
  const paths = ['../data/processed/tta_communes_cee.geojson', '../data/processed/tta_provinces_cee.geojson', '../data/processed/tta_industrial_sites.geojson'];
  return Promise.all(paths.map(async path => {
    const response = await fetch(path);
    if (!response.ok) throw Error(path + ' returned ' + response.status);
    return response.json();
  }));
}
load().then(([communes, provinces, sites]) => {
  const bands = [25, 100, 250, 1000, Infinity];
  const colors = ['#eef5ed', '#c5e4d6', '#8ac9b5', '#499d87', '#176554'];
  const communeLayer = L.geoJSON(communes, {style: feature => {
    const count = feature.properties.industrial_establishment_count;
    return {color:'#487a72', weight:1,
      fillColor: count == null ? '#a3aca8' : colors[bands.findIndex(limit => count < limit)],
      fillOpacity:.65};
  }, onEachFeature: interactive});
  const provinceLayer = L.geoJSON(provinces, {style:{color:'#193733',weight:2,fill:false}, onEachFeature:interactive});
  const siteLayer = L.geoJSON(null, {pointToLayer: (feature, latlng) => L.circleMarker(latlng, {
    radius: 6, weight: 1, color: '#fff', fillOpacity: .95,
    fillColor: feature.properties.is_textile_apparel ? '#aa375f' : '#08766a'
  }), onEachFeature:interactive});
  map.fitBounds(provinceLayer.getBounds(), {padding:[20,20]});
  for (const [id, key] of [['province','province_prefecture'],['sector','sector_label'],['subsector','textile_subsector']]) {
    for (const value of [...new Set(sites.features.map(f => f.properties[key] || 'Unknown'))].sort()) {
      byId(id).add(new Option(value.replaceAll('_',' '), value));
    }
  }
  function updateSites() {
    const matches = sites.features.filter(({properties:p}) =>
      (!byId('province').value || (p.province_prefecture || 'Unknown') === byId('province').value) &&
      (!byId('sector').value || (p.sector_label || 'Unknown') === byId('sector').value) &&
      (!byId('subsector').value || (p.textile_subsector || 'Unknown') === byId('subsector').value));
    const mapped = matches.filter(feature => feature.geometry);
    const unlocated = matches.filter(feature => !feature.geometry);
    siteLayer.clearLayers().addData(mapped);
    const section = byId('unlocated');
    section.replaceChildren();
    if (byId('sites').checked && unlocated.length) {
      const heading = document.createElement('h2');
      heading.textContent = 'Sites without verified locations';
      section.append(heading);
      for (const feature of unlocated) {
        const button = document.createElement('button');
        button.textContent = feature.properties.name;
        button.onclick = () => details(feature);
        section.append(button);
      }
    }
    const coverage = communes.features.filter(f => f.properties.industrial_establishment_count != null).length;
    byId('status').textContent = communes.features.length + ' commune boundaries · ' + coverage +
      ' with CEE industry counts · ' + (byId('sites').checked ? mapped.length + ' mapped sites · ' + unlocated.length + ' without locations' : 'Site layer hidden');
  }
  for (const [id, layer] of [['communes',communeLayer],['provinces',provinceLayer],['sites',siteLayer]]) {
    byId(id).onchange = event => {
      if (event.target.checked) layer.addTo(map); else layer.remove();
      if (id === 'sites') updateSites();
    };
    if (byId(id).checked) layer.addTo(map);
  }
  byId('province').onchange = byId('sector').onchange = byId('subsector').onchange = updateSites;
  updateSites();
}).catch(error => { byId('status').textContent = 'Atlas could not load. ' + error.message; });
