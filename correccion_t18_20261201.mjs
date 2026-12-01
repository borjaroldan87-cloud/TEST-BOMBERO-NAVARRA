import pg from 'pg';
const { Client } = pg;
const url = process.env.DATABASE_URL;
if (!url) throw new Error('Corrección T18: falta DATABASE_URL; no se ha modificado la base de datos.');
const client = new Client({connectionString:url, connectionTimeoutMillis:15000});
const excluded = [7457,7458,7459];
const fixes = [
 {id:7571, old:4436, page:269, pdf:23, case:'A', concept:'Caso A: conexión a la estación de recarga mediante cable terminado en una clavija, con el cable solidario al vehículo eléctrico.', evidence:'Figura 1. Caso A. Conexión del VEHÍCULO ELÉCTRICO a la estación de recarga mediante un cable terminado en una clavija con el cable solidario al VEHÍCULO ELÉCTRICO.', stem:'Según la ITC-BT-52, ¿qué característica distingue el cable de conexión del caso A respecto de los casos B y C?', options:['El cable es un accesorio independiente del vehículo y termina en una clavija y un conector.','El cable forma parte de la instalación fija y termina en un conector.','El cable es solidario al vehículo eléctrico y termina en una clavija.','El cable incorpora el cargador, como en la conexión del vehículo eléctrico ligero del caso D.'], correct:2, explanation:'En el caso A el cable es solidario al vehículo y termina en una clavija. En B es un accesorio del vehículo y en C forma parte de la instalación fija.'},
 {id:7575, old:4442, page:271, pdf:25, case:'C', concept:'Caso C: conexión a la estación de recarga mediante un cable terminado en un conector que forma parte de la instalación fija.', evidence:'Figura 3. Caso C. Conexión del VEHÍCULO ELÉCTRICO a la estación de recarga mediante un cable terminado en un conector: el cable forma parte de la instalación fija.', stem:'En relación con los tipos de conexión de la ITC-BT-52, señale la afirmación INCORRECTA respecto del caso C.', options:['El cable de conexión forma parte de la instalación fija.','El cable de conexión termina en un conector.','El cable conecta el vehículo eléctrico con la estación de recarga.','El cable es un accesorio del vehículo eléctrico, terminado en una clavija y un conector.'],correct:3, explanation:'La opción D describe el caso B, no el C. En el caso C el cable forma parte de la instalación fija y termina en un conector.'}
];
const otherLegends=[
 {id:7573, page:'270', concept:'Caso B: conexión mediante un cable terminado en un extremo en una clavija y por el otro en un conector; el cable es un accesorio del vehículo eléctrico.',evidence:'Figura 2. Caso B. Conexión del VEHÍCULO ELÉCTRICO a la estación de recarga mediante un cable terminado en un extremo en una clavija y por el otro en un conector: el cable es un accesorio del VEHÍCULO ELÉCTRICO.'},
 {id:7576, page:'271', concept:'Caso D: conexión de un vehículo eléctrico ligero a la estación de recarga mediante un cable terminado en un conector que incorpora el cargador.',evidence:'Figura 4. Caso D. Conexión de un VEHÍCULO ELÉCTRICO ligero a la estación de recarga mediante un cable terminado en un conector: el cable incorpora el cargador.'}
];
async function main(){
 await client.connect();
 try{
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout = '10s'");
  await client.query("SET LOCAL statement_timeout = '30s'");
  await client.query('SELECT pg_advisory_xact_lock(18122026)');
  const {rows:[db]}=await client.query('SELECT current_database() AS name');
  if(db.name!=='test_bombero_navarra_db') throw new Error('Base de datos inesperada: '+db.name);
  const {rows:[topic]}=await client.query('SELECT name FROM topics WHERE id=19');
  if(!topic||!topic.name.includes('BAJA TENSION')) throw new Error('El tema 18 no corresponde al ID esperado');
  const ids=[...excluded,...fixes.map(x=>x.id),...otherLegends.map(x=>x.id)];
  const {rows:cov}=await client.query('SELECT id,topic_id,manual_page,concept FROM coverage_items WHERE id=ANY($1::int[]) FOR UPDATE',[ids]);
  if(cov.length!==ids.length||cov.some(x=>x.topic_id!==19)) throw new Error('Identificadores de cobertura inesperados');
  for(const id of excluded){if(cov.find(x=>x.id===id).manual_page!=='100')throw new Error('Página inesperada en cobertura '+id);}
  const expected={1580:7457,4450:7458,4418:7459,4436:7571,4442:7575};
  const {rows:old}=await client.query('SELECT id,coverage_item_id,question_family,difficulty,validation_version FROM question_bank WHERE id=ANY($1::bigint[]) FOR UPDATE',[Object.keys(expected)]);
  if(old.length!==5||old.some(x=>expected[x.id]!==x.coverage_item_id))throw new Error('Preguntas históricas inesperadas');
  // No se borran preguntas ni sesiones. Las preguntas originales quedan disponibles para el historial.
  await client.query('UPDATE coverage_items SET exam_relevant=false WHERE topic_id=19 AND id=ANY($1::int[])',[excluded]);
  await client.query('UPDATE question_bank SET active=false,updated_at=now() WHERE coverage_item_id=ANY($1::int[]) AND active=true',[excluded]);
  for(const f of [...fixes,...otherLegends]){
   const row=cov.find(x=>x.id===f.id);
   if(row.manual_page!==String(f.page)||(!row.concept.startsWith('Leyenda de componentes')&&row.concept!==f.concept))throw new Error('Cobertura de figura inesperada: '+f.id);
   await client.query("UPDATE coverage_items SET concept=$2,source_evidence=$3,item_type='concepto',evaluation_type='comprension' WHERE id=$1 AND topic_id=19",[f.id,f.concept,f.evidence]);
   // Inhabilita preguntas de la leyenda, conservando el historial. No toca preguntas nuevas válidas.
   await client.query("UPDATE question_bank SET active=false,updated_at=now() WHERE coverage_item_id=$1 AND active=true AND graphic IS NULL AND (stem ~* 'leyenda|número|numeración|designado|asignada')",[f.id]);
  }
  await client.query('UPDATE question_bank SET active=false,updated_at=now() WHERE id=ANY($1::bigint[]) AND active=true',[fixes.map(x=>x.old)]);
  for(const f of fixes){
   const original=old.find(x=>Number(x.id)===f.old);
   const {rows:existing}=await client.query('SELECT id FROM question_bank WHERE coverage_item_id=$1 AND stem=$2 AND active=true',[f.id,f.stem]);
   if(!existing.length)await client.query('INSERT INTO question_bank (coverage_item_id,stem,options,correct_index,explanation,source_evidence,source_page,manual_page,question_family,difficulty,graphic,active,validation_version) VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9,$10,NULL,true,$11)',[f.id,f.stem,JSON.stringify(f.options),f.correct,f.explanation,f.evidence,f.pdf,String(f.page),original.question_family,original.difficulty,original.validation_version]);
  }
  const {rows:[check]}=await client.query('SELECT (SELECT count(*)::int FROM coverage_items WHERE id=ANY($1::int[]) AND exam_relevant) AS coverage_active,(SELECT count(*)::int FROM question_bank WHERE active AND (coverage_item_id=ANY($1::int[]) OR id=ANY($2::bigint[]))) AS invalid_active',[excluded,fixes.map(x=>x.old)]);
  if(check.coverage_active||check.invalid_active)throw new Error('La verificación de exclusión ha fallado');
  await client.query('COMMIT');
  console.log('[T18 2026-12-01] Corrección aplicada. Cobertura fuera de temario excluida; leyendas convertidas a conocimiento técnico; historial intacto.');
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{await client.end();}
}
main().catch(e=>{console.error('[T18 2026-12-01]',e.message);process.exitCode=1;});
