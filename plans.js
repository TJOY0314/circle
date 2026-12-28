export const FREE_PROJECT_LIMIT=10, FREE_NODE_LIMIT=200;
export function checkProjectLimit(count){if(count>=FREE_PROJECT_LIMIT)throw Error('소유 프로젝트는 10개까지 만들 수 있어요.')}
export function checkNodeLimit(count){if(count>=FREE_NODE_LIMIT)throw Error('프로젝트마다 개념어는 200개까지 만들 수 있어요.')}
