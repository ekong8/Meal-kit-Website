require("dotenv").config()
const mongoose = require("mongoose")
const { MongoStore } = require("connect-mongo")
const createApp = require("./app")
const { seed } = require("./scripts/seed")

async function start() {
  const { MONGO_DB_CONNECTION_STRING, SECRET_KEY, PORT = 3000 } = process.env
  if (!MONGO_DB_CONNECTION_STRING) {
    throw new Error("MONGO_DB_CONNECTION_STRING 환경 변수가 필요합니다. README의 실행 방법을 확인하세요.")
  }

  await mongoose.connect(MONGO_DB_CONNECTION_STRING)
  console.log("Connected to MongoDB")

  // 상품이 하나도 없을 때만 예시 데이터를 넣습니다.
  await seed()

  const sessionStore = MongoStore.create({ client: mongoose.connection.getClient() })
  createApp({ sessionStore, secret: SECRET_KEY }).listen(PORT, () => {
    console.log(`Server has started on port ${PORT}`)
  })
}

start().catch((err) => {
  console.error("Failed to start:", err.message)
  process.exit(1)
})
