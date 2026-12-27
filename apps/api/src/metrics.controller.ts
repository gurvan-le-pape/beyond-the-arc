import { Controller, Get, Header } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { collectDefaultMetrics, register } from "@prometheus-io/client";

collectDefaultMetrics();

/** For Prometheus, inside the cluster. Outside `/api`, so the ingress never serves it. */
@ApiExcludeController()
@Controller("metrics")
export class MetricsController {
  @Get()
  @Header("Content-Type", register.contentType)
  metrics() {
    return register.metrics();
  }
}
