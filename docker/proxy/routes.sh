#!/bin/sh
# Prints Traefik's routes for the site and the API behind one address, as a cluster's Ingress
# sends them, with the security headers of the cluster's own file:
#
#   routes.sh <web host:port> <api host:port> <security-headers.yaml>
#
# The local stack's proxy runs it (docker/docker-compose.yml), and so does boot-check.sh.
set -eu

cat << YAML
http:
  routers:
    api: { rule: "PathPrefix(\`/api\`)", service: api, middlewares: [security-headers] }
    web: { rule: "PathPrefix(\`/\`)", service: web, middlewares: [security-headers] }
  services:
    api: { loadBalancer: { servers: [{ url: "http://$2" }] } }
    web: { loadBalancer: { servers: [{ url: "http://$1" }] } }
  middlewares:
    security-headers:
$(sed -e '1,/^spec:/d' -e 's/^/    /' "$3")
YAML
