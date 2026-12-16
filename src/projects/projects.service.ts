import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";

import { RedisCacheService } from "../common/cache/redis-cache.service";
import { Project, ProjectDocument } from "./project.schema";
import { ProjectsQueryDto } from "./projects-query.dto";

type ProjectRecord = Project & { _id: Types.ObjectId };

@Injectable()
export class ProjectsService {
  private readonly cachePrefix = "public:v1:projects";

  constructor(
    @InjectModel(Project.name) private readonly projectModel: Model<Project>,
    private readonly cache: RedisCacheService,
  ) {}

  async findPublished(query: ProjectsQueryDto) {
    const limit = this.normaliseLimit(query.limit);
    const cacheKey = `${this.cachePrefix}:list:${JSON.stringify({ q: query.q ?? "", location: query.location ?? "", limit })}`;
    const cached = await this.cache.get<ReturnType<ProjectsService["toPublicProject"]>[]>(cacheKey);

    if (cached) {
      return { data: cached, meta: { source: "cache" as const } };
    }

    const filter: Record<string, unknown> = { status: "published" };
    const search = query.q?.trim();
    const location = query.location?.trim();

    if (search) {
      const expression = new RegExp(this.escapeRegExp(search), "i");
      filter.$or = [{ name: expression }, { location: expression }, { details: expression }, { tag: expression }];
    }

    if (location) {
      filter.location = new RegExp(this.escapeRegExp(location), "i");
    }

    const projects = await this.projectModel.find(filter).sort({ order: 1, createdAt: -1 }).limit(limit).lean<ProjectRecord[]>();
    const data = projects.map((project) => this.toPublicProject(project));
    await this.cache.set(cacheKey, data);

    return { data, meta: { source: "database" as const } };
  }

  async findPublishedBySlug(slug: string) {
    const cacheKey = `${this.cachePrefix}:detail:${slug}`;
    const cached = await this.cache.get<ReturnType<ProjectsService["toPublicProject"]>>(cacheKey);

    if (cached) {
      return { data: cached, meta: { source: "cache" as const } };
    }

    const project = await this.projectModel.findOne({ slug, status: "published" }).lean<ProjectRecord>();
    if (!project) return null;

    const data = this.toPublicProject(project);
    await this.cache.set(cacheKey, data);
    return { data, meta: { source: "database" as const } };
  }

  private toPublicProject(project: ProjectRecord | ProjectDocument) {
    const record = "toObject" in project ? project.toObject() : project;
    return {
      id: record._id.toString(),
      slug: record.slug,
      name: record.name,
      location: record.location,
      price: record.price,
      details: record.details,
      facts: record.facts,
      tag: record.tag,
      image: record.image,
    };
  }

  private normaliseLimit(value?: string): number {
    const parsed = Number(value ?? 6);
    return Number.isFinite(parsed) ? Math.min(Math.max(Math.trunc(parsed), 1), 24) : 6;
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
}
