import { config } from "dotenv";
import { connect, model } from "mongoose";

import { Project, ProjectSchema } from "../projects/project.schema";
import { demoProjects } from "../projects/seed/projects.seed";

config();

async function seed(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required");

  const connection = await connect(uri);
  const projectModel = connection.model(Project.name, ProjectSchema);

  for (const project of demoProjects) {
    await projectModel.updateOne({ slug: project.slug }, { $set: project }, { upsert: true });
  }

  console.log(`Seeded ${demoProjects.length} demo projects`);
  await connection.disconnect();
}

void seed().catch(async (error: unknown) => {
  console.error(error);
  await connectionCleanup();
  process.exitCode = 1;
});

async function connectionCleanup(): Promise<void> {
  const ProjectModel = model(Project.name, ProjectSchema);
  if (ProjectModel.db.readyState !== 0) await ProjectModel.db.close();
}
