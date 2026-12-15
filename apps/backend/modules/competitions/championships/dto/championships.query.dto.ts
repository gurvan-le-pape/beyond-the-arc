// apps/backend/modules/competitions/championships/dto/championships.query.dto.ts
import { CompetitionScopeQueryDto } from "@common/dto";
import { ApiPropertyOptional } from "@nestjs/swagger";

/**
 * The championships list's filters: the competition scope every list shares,
 * with `leagueId` and `committeeId` re-described, because here they select a
 * championship's organiser rather than a club's.
 */
export class GetChampionshipsQueryDto extends CompetitionScopeQueryDto {
  @ApiPropertyOptional({
    description:
      "League ID: championships in that league's area, its own regional ones and its committees' departmental ones; add level=regional for the league's own",
    example: 1,
    type: Number,
  })
  declare leagueId?: number;

  @ApiPropertyOptional({
    description:
      "Committee ID: championships organised by that committee (departmental)",
    example: 5,
    type: Number,
  })
  declare committeeId?: number;
}
