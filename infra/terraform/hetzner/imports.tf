# Everything in this stack exists already: Terraform adopts it, never creates it.
import {
  to = hcloud_firewall.k3s
  id = "12166174"
}

import {
  to = hcloud_server.staging
  id = "126081500"
}

import {
  to = hcloud_server.k3s
  id = "177696102"
}

import {
  to = hcloud_primary_ip.staging_ipv4
  id = "125478068"
}

import {
  to = hcloud_primary_ip.k3s_ipv4
  id = "165126206"
}
