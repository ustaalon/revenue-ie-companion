# Untested example. Copilot CLI must be installed and authenticated inside the image.
FROM node:22-slim
WORKDIR /app
COPY . .
ENV HOST=0.0.0.0 PORT=3210
EXPOSE 3210
CMD ["node", "server.js"]
# Publish to loopback only:
#   docker run -p 127.0.0.1:3210:3210 revenue-companion
