// A writer can receive editorialBrief as context after a review. Only the
// review jobs themselves belong on the isolated channel.
export function reviewTicket({task,kind,audienceBrief,editorialBrief,batch}){
  const header={task,kind,isolated:true};
  if(kind==='audience')return {...header,audienceBrief};
  if(kind==='editorial')return {...header,editorialBrief};
  if(['audience','pending'].includes(batch?.screening?.state))return {...header,batch};
}

export function wakePayload(origin,ticket){
  const event='quickcut.task';
  const review=reviewTicket(ticket);
  if(review)return {event,...review};
  const {task,kind,id,version,token,directorBrief,scoutBrief,rewriteBrief,
    flow,feedback,finalReview,production,scene,creativeBrief,planning,
    editorialBrief,feasibilityBrief,comparisonBrief,craftChecks,batch}=ticket;
  return {event,task,kind,origin,id,version,token,directorBrief,scoutBrief,rewriteBrief,
    flow,feedback,finalReview,production,scene,creativeBrief,planning,
    editorialBrief,feasibilityBrief,comparisonBrief,craftChecks,batch,
    creativeSkill:batch?ticket.creativeSkill:undefined};
}
