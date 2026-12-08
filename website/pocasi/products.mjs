const fields = list => list.split(' ');
const daysAgo = (days, now) => new Date(now - days * 86400000).toISOString().slice(0,10);

export const products = {
  short:{host:'api', path:'forecast', group:'minutely_15', params:{forecast_minutely_15:48,timezone:'auto'},
    fields:fields('temperature_2m precipitation rain showers snowfall wind_speed_10m wind_gusts_10m shortwave_radiation')},
  air:{host:'air-quality-api', path:'air-quality', group:'hourly', params:{forecast_days:3,timezone:'auto'},
    fields:fields('european_aqi us_aqi pm2_5 pm10 nitrogen_dioxide ozone carbon_monoxide sulphur_dioxide dust aerosol_optical_depth ammonia alder_pollen birch_pollen grass_pollen mugwort_pollen olive_pollen ragweed_pollen uv_index uv_index_clear_sky')},
  land:{host:'api', path:'forecast', group:'hourly', params:{forecast_days:3,timezone:'auto'},
    fields:fields('soil_temperature_0cm soil_temperature_6cm soil_temperature_18cm soil_temperature_54cm soil_moisture_0_to_1cm soil_moisture_1_to_3cm soil_moisture_3_to_9cm soil_moisture_9_to_27cm soil_moisture_27_to_81cm et0_fao_evapotranspiration evapotranspiration vapour_pressure_deficit shortwave_radiation direct_radiation diffuse_radiation direct_normal_irradiance global_tilted_irradiance terrestrial_radiation')},
  atmosphere:{host:'api', path:'forecast', group:'hourly', params:{forecast_days:3,timezone:'auto'},
    fields:fields('wet_bulb_temperature_2m lifted_index boundary_layer_height wind_speed_80m wind_speed_120m wind_speed_180m temperature_850hPa geopotential_height_500hPa relative_humidity_850hPa')},
  marine:{host:'marine-api', path:'marine', group:'hourly', params:{forecast_days:3,timezone:'auto',cell_selection:'sea'},
    fields:fields('wave_height wave_direction wave_period wind_wave_height swell_wave_height sea_surface_temperature ocean_current_velocity ocean_current_direction sea_level_height_msl')},
  flood:{host:'flood-api', path:'flood', group:'daily', params:{forecast_days:7},
    fields:fields('river_discharge river_discharge_mean river_discharge_median river_discharge_min river_discharge_max river_discharge_p25 river_discharge_p75')},
  ensemble:{host:'ensemble-api', path:'ensemble', group:'hourly', params:{forecast_days:3,timezone:'auto',models:'icon_seamless'},
    fields:fields('temperature_2m precipitation wind_speed_10m'), reduce:'ensemble'},
  archive:{host:'archive-api', path:'archive', group:'daily', dates:true, params:{timezone:'auto'},
    fields:fields('temperature_2m_max temperature_2m_min precipitation_sum snowfall_sum wind_speed_10m_max sunshine_duration')},
  historical:{host:'historical-forecast-api', path:'forecast', group:'daily', dates:true, params:{timezone:'auto'},
    fields:fields('temperature_2m_max temperature_2m_min precipitation_sum wind_speed_10m_max')},
  previous:{host:'previous-runs-api', path:'forecast', group:'hourly', params:{forecast_days:3,timezone:'auto'},
    fields:fields('temperature_2m temperature_2m_previous_day1 temperature_2m_previous_day3 precipitation precipitation_previous_day1')},
  single:{host:'single-runs-api', path:'forecast', group:'hourly', run:true, params:{models:'ecmwf_ifs'},
    fields:fields('temperature_2m precipitation wind_speed_10m')},
  seasonal:{host:'seasonal-api', path:'seasonal', group:'daily', params:{forecast_days:45},
    fields:fields('temperature_2m_max temperature_2m_min precipitation_sum'), reduce:'ensemble'},
  projections:{host:'climate-api', path:'climate', group:'daily', year:true, params:{models:'MRI_AGCM3_2_S'},
    fields:fields('temperature_2m_mean precipitation_sum'), reduce:'monthly'},
};

export function productURL(id, place, date, now = Date.now()) {
  const product = products[id];
  const url = new URL('https://' + product.host + '.open-meteo.com/v1/' + product.path);
  const params = {latitude:place.latitude.toFixed(5),longitude:place.longitude.toFixed(5), ...product.params,
    [product.group]:product.fields.join(',')};
  if (product.dates) {
    const start = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(start) || date > daysAgo(12,now)) throw new Error('Invalid start date');
    params.start_date = date;
    params.end_date = daysAgo(-6,start);
  }
  if (product.run) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        date < '2024-01-01' || date > daysAgo(2,now)) throw new Error('Invalid run date');
    params.run = date + 'T00:00';
  }
  if (product.year) {
    const year = Number(date);
    if (!Number.isInteger(year) || year < 2030 || year > 2050) throw new Error('Invalid projection year');
    params.start_date = year + '-01-01';
    params.end_date = year + '-12-31';
  }
  url.search = new URLSearchParams(params);
  return url;
}

export function productRows(data, product) {
  const group = data?.[product.group];
  if (!Array.isArray(group?.time)) return {columns:[],rows:[]};
  const units = data[product.group + '_units'] ?? {};
  const columns = [];
  const values = [];
  for (const field of product.fields) {
    if (product.reduce === 'ensemble') {
      const prefix = field + '_member';
      const members = Object.keys(group).filter(name => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)));
      const stats = group.time.map((_,i) => {
        const sample = members.map(key => group[key]?.[i]).filter(Number.isFinite).sort((a,b) => a-b);
        if (!sample.length) return [];
        const middle = Math.floor(sample.length/2);
        return [sample[0],sample.length % 2 ? sample[middle] : (sample[middle-1]+sample[middle])/2,sample.at(-1),sample.length];
      });
      for (const [i,stat] of ['ensembleMin','ensembleMedian','ensembleMax','ensembleCount'].entries()) {
        columns.push({field,stat,unit:stat === 'ensembleCount' ? '' : units[members[0]]});
        values.push(stats.map(row => row[i]));
      }
    } else {
      columns.push({field,unit:units[field]});
      values.push(group[field] ?? []);
    }
  }
  let rows = group.time.map((time,i) => [time,...values.map(series => series[i])]);
  if (product.reduce === 'monthly') {
    const months = new Map();
    for (const row of rows) {
      const month = row[0].slice(0,7);
      if (!months.has(month)) months.set(month,[]);
      months.get(month).push(row);
    }
    rows = [...months].map(([month,days]) => [month,...columns.map(({field},i) => {
      const sample = days.map(row => row[i+1]);
      if (!sample.every(Number.isFinite)) return null;
      const sum = sample.reduce((total,x) => total+x,0);
      return field === 'precipitation_sum' ? sum : sum/sample.length;
    })]);
  }
  const active = columns.map((_,i) => i).filter(i => rows.some(row => Number.isFinite(row[i+1])));
  return {columns:active.map(i => columns[i]),rows:rows.map(row => [row[0],...active.map(i => row[i+1])])};
}

export function distanceToGrid(place, data) {
  if (!Number.isFinite(data.latitude) || !Number.isFinite(data.longitude)) return null;
  const radians = Math.PI/180;
  const deltaLat = (data.latitude-place.latitude)*radians;
  const deltaLon = (data.longitude-place.longitude)*radians;
  const a = Math.sin(deltaLat/2)**2 + Math.cos(place.latitude*radians)*Math.cos(data.latitude*radians)*Math.sin(deltaLon/2)**2;
  return 6371*2*Math.asin(Math.min(1,Math.sqrt(a)));
}
