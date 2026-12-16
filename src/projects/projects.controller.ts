import { Controller, Get, NotFoundException, Param, Query } from "@nestjs/common";

import { ProjectsQueryDto } from "./projects-query.dto";
import { ProjectsService } from "./projects.service";

@Controller("projects")
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  findPublished(@Query() query: ProjectsQueryDto) {
    return this.projectsService.findPublished(query);
  }

  @Get(":slug")
  async findPublishedBySlug(@Param("slug") slug: string) {
    const project = await this.projectsService.findPublishedBySlug(slug);
    if (!project) throw new NotFoundException("Project not found");
    return project;
  }
}
