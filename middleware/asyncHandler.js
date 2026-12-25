// async 라우트에서 생긴 오류를 Express 오류 처리기로 넘깁니다.
module.exports = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
