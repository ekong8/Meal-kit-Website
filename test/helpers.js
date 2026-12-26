const mongoose = require("mongoose")
const createApp = require("../app")
const { seed } = require("../scripts/seed")

let memoryServer
let server
let baseUrl

// TEST_MONGO_URL이 있으면 그 서버를, 없으면 메모리 MongoDB를 내려받아 씁니다.
// 실수로 실제 데이터를 지우지 않도록 DB 이름은 항상 mealkit_test로 고정합니다.
async function start() {
  let url = process.env.TEST_MONGO_URL
  if (!url) {
    const { MongoMemoryServer } = require("mongodb-memory-server-core")
    memoryServer = await MongoMemoryServer.create()
    url = memoryServer.getUri()
  }
  await mongoose.connect(url, { dbName: "mealkit_test" })
  await mongoose.connection.dropDatabase()
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()))
  await seed()

  await new Promise((resolve) => {
    server = createApp({ secret: "test-secret" }).listen(0, resolve)
  })
  baseUrl = `http://127.0.0.1:${server.address().port}`
}

async function stop() {
  server?.close()
  server?.closeAllConnections()
  await mongoose.disconnect()
  await memoryServer?.stop()
}

// 쿠키를 기억하는 간단한 브라우저입니다.
function createClient() {
  let cookie = ""
  return async function request(method, path, form, headers = {}) {
    const response = await fetch(baseUrl + path, {
      method,
      redirect: "manual",
      headers: cookie ? { ...headers, cookie } : headers,
      body: form ? new URLSearchParams(form) : undefined,
    })
    const setCookie = response.headers.getSetCookie()[0]
    if (setCookie) cookie = setCookie.split(";")[0]
    return { status: response.status, location: response.headers.get("location"), body: await response.text() }
  }
}

let count = 0
async function createMember() {
  const request = createClient()
  const username = `member${++count}@example.com`
  const response = await request("POST", "/user/registration", {
    firstName: "Test",
    lastName: "Member",
    username,
    password: "password123",
    passwordConfirm: "password123",
  })
  if (response.status !== 302) throw new Error(`registration failed: ${response.status}`)
  return { request, username }
}

const url = (path) => baseUrl + path

module.exports = { start, stop, createClient, createMember, url }
