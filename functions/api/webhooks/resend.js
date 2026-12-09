import admin from '../../../server/index.js';

export const onRequest = ({request, env}) => admin.fetch(request, env);
