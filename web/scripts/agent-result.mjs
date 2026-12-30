// Keep the lease, version and target from the bridge, never from a host reply.
export function agentResult(ticket, input) {
  const result={...ticket,action:input.action};
  for(const key of ['message','change','craft','skippedRules','sceneReviews','comparison',
    'audienceReview','contextId','feasibilityReview','editorialReview','assistance']){
    if(Object.hasOwn(input,key))result[key]=input[key];
  }
  return result;
}
