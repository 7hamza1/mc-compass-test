// Web server stand-in: requests come from the test app's simulated phone, answers go back to it.
#pragma once
#include <Arduino.h>
#include <functional>
class WebServer {
 public:
  typedef std::function<void(void)> Handler;
  WebServer(int port = 80) {}
  void on(const char *path, Handler h);
  void onNotFound(Handler h) { notFound = h; }
  void begin() {}
  void stop() {}
  void handleClient();
  String arg(const char *name);
  bool hasArg(const char *name);
  void send(int code, const char *type, const char *body);
  void send(int code, const char *type, const String &body) { send(code, type, body.c_str()); }
 private:
  static const int MAXR = 8;
  const char *paths[MAXR] = {0};
  Handler handlers[MAXR];
  int n = 0;
  Handler notFound;
};
