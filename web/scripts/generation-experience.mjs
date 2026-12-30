// Only a completed generation with its own shot review is a sample.
import {createHash} from 'node:crypto';
function table(db){
  db.exec(`CREATE TABLE IF NOT EXISTS motion_reviews(
    task TEXT PRIMARY KEY, model TEXT, signature TEXT, failed INTEGER, reviewed INTEGER);
    CREATE INDEX IF NOT EXISTS motion_model ON motion_reviews(model,reviewed)`);
}
export function recordMotion(db,plan){
  const {runs=[],sceneReviews=[]}=plan.workspace;
  for(const job of runs){
    if(job.phase!=='video'||job.state!=='complete'||!job.taskId||!job.model||!job.signature||!job.dispatched||
      !plan.assets.some(a=>a.id===job.asset&&a.generated&&a.kind==='video'))continue;
    const review=sceneReviews.findLast(r=>r.stage==='image'&&r.uid===job.uid&&r.asset===job.asset&&r.at>=job.dispatched);
    if(!review||!['pass','fail'].includes(review.verdict))continue;
    table(db);
    db.prepare(`INSERT INTO motion_reviews VALUES(?,?,?,?,?) ON CONFLICT(task) DO UPDATE SET
      failed=excluded.failed, reviewed=excluded.reviewed WHERE excluded.reviewed>motion_reviews.reviewed`)
      .run(createHash('sha256').update(String(job.taskId)).digest('hex'),job.model,job.signature,Number(review.verdict==='fail'),review.at);
  }
}
export function motionHistory(db,model){
  table(db);
  const rows=db.prepare(`SELECT signature,count(*) AS total,sum(failed) AS failures FROM
    (SELECT * FROM motion_reviews WHERE model=? ORDER BY reviewed DESC,task LIMIT 300) GROUP BY signature`).all(model);
  return {model,rows};
}
