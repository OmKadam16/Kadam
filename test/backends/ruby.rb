# D-56 contract backend: Ruby, standard library only (WEBrick).
require "json"
require "webrick"

port, site = Integer(ARGV[0]), ARGV[1]
last_order = nil
server = WEBrick::HTTPServer.new(BindAddress: "127.0.0.1", Port: port, Logger: WEBrick::Log.new(File::NULL), AccessLog: [])

jar = ->(request) { request.cookies.map { |cookie| [cookie.name, cookie.value] }.to_h }
answer = lambda do |response, status, value|
  response.status = status
  response["Content-Type"] = "application/json"
  response.body = JSON.generate(value)
end

server.mount_proc("/session") do |request, response|
  next answer.call(response, 404, {}) unless request.request_method == "POST"
  response.status = 204
  response.cookies << WEBrick::Cookie.new("sid", "s3cr3t").tap { |c| c.path = "/" }
  response.cookies << WEBrick::Cookie.new("csrftoken", "tok123").tap { |c| c.path = "/" }
end
server.mount_proc("/api/products") do |request, response|
  next answer.call(response, 401, { error: "signed out" }) unless jar.call(request)["sid"] == "s3cr3t"
  answer.call(response, 200, [{ name: "Apples" }, { name: "Pears" }])
end
server.mount_proc("/api/orders") do |request, response|
  cookies = jar.call(request)
  next answer.call(response, 404, {}) unless request.request_method == "POST"
  next answer.call(response, 401, { error: "signed out" }) unless cookies["sid"] == "s3cr3t"
  next answer.call(response, 403, { error: "csrf" }) unless request["X-CSRFToken"] == "tok123"
  last_order = JSON.parse(request.body)
  answer.call(response, 201, { ok: true })
end
server.mount_proc("/api/last-order") do |_request, response|
  last_order.nil? ? answer.call(response, 404, {}) : answer.call(response, 200, last_order)
end
server.mount("/", WEBrick::HTTPServlet::FileHandler, site)
trap("TERM") { server.shutdown }
puts "ready"
$stdout.flush
server.start
